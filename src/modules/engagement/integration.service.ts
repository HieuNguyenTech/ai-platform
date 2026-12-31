import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';
import { decryptSecret, encryptSecret } from '../../common/crypto';
import { EngagementGateway } from './engagement.gateway';
import { ChatService } from '../chat/chat.service';
import { ChatSettingsService } from '../chat/chat-settings.service';

@Injectable()
export class EngagementService {
  constructor(@InjectPool() private readonly pool: Pool, private readonly gateway: EngagementGateway, private readonly chat: ChatService, private readonly settings: ChatSettingsService) {}
  private creds(v:string):any { try{return JSON.parse(decryptSecret(v));}catch{return {accessToken:decryptSecret(v)};} }
  private verify(h:string,a:string,d:string,t:string,s:string){const e=createHash('sha256').update(a+d+t+s).digest('hex');const x=h.trim().replace(/^mac\s*=\s*/i,'').trim();return x.length===e.length&&timingSafeEqual(Buffer.from(x),Buffer.from(e));}
  private async facebookAction(uid:string, token:string, action:'typing_on'|'typing_off') {
    const response = await fetch(`https://graph.facebook.com/v27.0/me/messages?access_token=${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ recipient: { id: uid }, sender_action: action })
    });
    const data:any = await response.json().catch(() => ({}));
    if (!response.ok || data.error) console.warn('[FacebookTyping] failed', response.status, data.error ?? data);
  }
  async facebookWebhookV2(id:string, payload:any, signature?:string, rawBody?:Buffer) {
    const c = (await this.pool.query(`SELECT * FROM channel_connections WHERE id=$1 AND channel='facebook' AND active`, [id])).rows[0];
    if (!c) throw new BadRequestException('Facebook connection not found');
    const cr = this.creds(c.credentials_enc);
    const expected = `sha256=${createHmac('sha256', String(cr.appSecret ?? '')).update(rawBody ?? Buffer.from(JSON.stringify(payload))).digest('hex')}`;
    if (!signature || signature !== expected) throw new UnauthorizedException('Facebook webhook signature không hợp lệ');
    const token = String(cr.pageAccessToken ?? '');
    for (const entry of payload?.entry ?? []) for (const event of entry.messaging ?? []) {
      if (event.message?.is_echo) continue;
      const uid = String(event.sender?.id ?? '');
      const text = String(event.message?.text ?? '').trim();
      if (!uid || !text || !c.collection_slug) continue;
      const externalId = String(event.message?.mid ?? randomUUID());
      const duplicate = await this.pool.query(`SELECT 1 FROM chat_messages WHERE channel='facebook' AND external_id=$1 LIMIT 1`, [externalId]);
      if (duplicate.rowCount) continue;
      let conversationId = (await this.pool.query(`SELECT id FROM chat_conversations WHERE collection_slug=$1 AND channel='facebook' AND user_ref=$2 AND status<>'closed' ORDER BY updated_at DESC LIMIT 1`, [c.collection_slug, uid])).rows[0]?.id;
      if (!conversationId) {
        conversationId = randomUUID();
        await this.pool.query(`INSERT INTO chat_conversations(id,collection_slug,user_ref,channel) VALUES($1,$2,$3,'facebook')`, [conversationId, c.collection_slug, uid]);
        this.gateway.publish({ type: 'conversation.created', conversationId });
      }
      await this.pool.query('UPDATE chat_conversations SET updated_at=NOW() WHERE id=$1', [conversationId]);
      const runtime = await this.settings.runtime(c.collection_slug);
      if (!runtime?.difyAppKey) continue;
      await this.facebookAction(uid, token, 'typing_on');
      let answer = '';
      let messageId:string|null = null;
      for await (const chunk of this.chat.chat({ slug:c.collection_slug, difyAppKey:runtime.difyAppKey, query:text, conversationId, userRef:uid, channel:'facebook', systemPrompt:runtime.systemPrompt, citationMinSimilarity:runtime.citationMinSimilarity, followUps:false }, new AbortController().signal)) {
        if (chunk.type === 'done') {
          messageId = chunk.messageId;
          answer = (await this.pool.query('SELECT answer FROM chat_messages WHERE id=$1', [chunk.messageId])).rows[0]?.answer ?? '';
        }
      }
      if (answer && token) {
        const response = await fetch(`https://graph.facebook.com/v27.0/me/messages?access_token=${encodeURIComponent(token)}`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({recipient:{id:uid},message:{text:answer}}) });
        const data:any = await response.json().catch(() => ({}));
        if (!response.ok || data.error) console.warn('[FacebookMessage] send failed', response.status, data.error ?? data);
      }
      await this.facebookAction(uid, token, 'typing_off');
      if (messageId) await this.pool.query(`UPDATE chat_messages SET external_id=$2,channel='facebook',sender_type='customer' WHERE id=$1`, [messageId, externalId]);
      await this.syncFacebookProfile(uid, c, cr);
      this.gateway.publish({ type:'message.created', conversationId });
    }
    return { ok:true };
  }
  private async refreshFacebookPageToken(c:any, cr:any):Promise<any>{if(!cr.userAccessToken||!cr.appId||!cr.appSecret)return cr;const exchange=await fetch(`https://graph.facebook.com/v27.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(String(cr.appId))}&client_secret=${encodeURIComponent(String(cr.appSecret))}&fb_exchange_token=${encodeURIComponent(String(cr.userAccessToken))}`);const exchanged:any=await exchange.json().catch(()=>({}));const userToken=String(exchanged.access_token??cr.userAccessToken);if(!userToken){console.warn('[FacebookToken] refresh failed',exchanged);return cr;}const pages=await fetch(`https://graph.facebook.com/v27.0/me/accounts?fields=id,access_token&access_token=${encodeURIComponent(userToken)}`);const pageData:any=await pages.json().catch(()=>({}));const page=pageData.data?.find((x:any)=>String(x.id)===String(c.external_account_id));if(!page?.access_token){console.warn('[FacebookToken] page token not found',pageData.error??pageData);return cr;}const next={...cr,userAccessToken:userToken,pageAccessToken:page.access_token};await this.pool.query('UPDATE channel_connections SET credentials_enc=$2,updated_at=NOW() WHERE id=$1',[c.id,encryptSecret(JSON.stringify(next))]);return next;}
  private async syncFacebookProfile(uid:string, c:any, cr:any){const identity=`facebook:${uid}`;const contact=(await this.pool.query(`SELECT c.id FROM contact_identities i JOIN contacts c ON c.id=i.contact_id WHERE i.channel='facebook' AND i.external_id=$1`,[identity])).rows[0];if(!contact)return;try{let response=await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(uid)}?fields=id,first_name,last_name,profile_pic,name,picture&access_token=${encodeURIComponent(String(cr.pageAccessToken??''))}`);let data:any=await response.json().catch(()=>({}));if(response.status===400&&data.error?.code===190){cr=await this.refreshFacebookPageToken(c,cr);response=await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(uid)}?fields=id,first_name,last_name,profile_pic,name,picture&access_token=${encodeURIComponent(String(cr.pageAccessToken??''))}`);data=await response.json().catch(()=>({}));}if(!response.ok||data.error){console.warn('[FacebookProfile] get profile failed',response.status,{error:data.error??data,uid});return;}const avatarUrl=String(data.profile_pic??data.picture?.data?.url??'');await this.pool.query(`UPDATE contacts SET name=COALESCE(NULLIF($2,''),name),metadata=metadata||$3::jsonb,updated_at=NOW() WHERE id=$1`,[contact.id,String(data.name??[data.first_name,data.last_name].filter(Boolean).join(' ')),JSON.stringify(avatarUrl?{avatarUrl,facebookId:String(data.id??uid)}:{facebookId:String(data.id??uid)})]);}catch(error){console.warn('[FacebookProfile] request failed',error instanceof Error?error.message:error);} }
  async facebookWebhook(id:string,p:any,sig?:string,rawBody?:Buffer){const c=(await this.pool.query(`SELECT * FROM channel_connections WHERE id=$1 AND channel='facebook' AND active`,[id])).rows[0];if(!c)throw new BadRequestException('Kết nối Facebook không tồn tại');const cr=this.creds(c.credentials_enc);const expected=`sha256=${createHmac('sha256',String(cr.appSecret??'')).update(rawBody??Buffer.from(JSON.stringify(p))).digest('hex')}`;if(!sig||sig!==expected)throw new UnauthorizedException('Facebook webhook signature không hợp lệ');for(const entry of p?.entry??[])for(const e of entry.messaging??[]){if(e.message?.is_echo)continue;const uid=String(e.sender?.id??'');const text=String(e.message?.text??'').trim();if(!uid||!text||!c.collection_slug)continue;const externalId=String(e.message?.mid??randomUUID());const seen=await this.pool.query('SELECT 1 FROM chat_messages WHERE channel=\'facebook\' AND external_id=$1 LIMIT 1',[externalId]);if(seen.rowCount)continue;let conv=(await this.pool.query(`SELECT id FROM chat_conversations WHERE collection_slug=$1 AND channel='facebook' AND user_ref=$2 AND status<>'closed' ORDER BY updated_at DESC LIMIT 1`,[c.collection_slug,uid])).rows[0]?.id;if(!conv){conv=randomUUID();await this.pool.query(`INSERT INTO chat_conversations(id,collection_slug,user_ref,channel) VALUES($1,$2,$3,'facebook')`,[conv,c.collection_slug,uid]);this.gateway.publish({type:'conversation.created',conversationId:conv});}await this.pool.query('UPDATE chat_conversations SET updated_at=NOW() WHERE id=$1',[conv]);const rt=await this.settings.runtime(c.collection_slug);if(!rt?.difyAppKey)continue;let answer='';let messageId:string|null=null;for await(const x of this.chat.chat({slug:c.collection_slug,difyAppKey:rt.difyAppKey,query:text,conversationId:conv,userRef:uid,channel:'facebook',systemPrompt:rt.systemPrompt,citationMinSimilarity:rt.citationMinSimilarity,followUps:false},new AbortController().signal))if(x.type==='done'){messageId=x.messageId;answer=(await this.pool.query('SELECT answer FROM chat_messages WHERE id=$1',[x.messageId])).rows[0]?.answer??'';}if(answer)await fetch(`https://graph.facebook.com/v20.0/me/messages?access_token=${encodeURIComponent(String(cr.pageAccessToken??''))}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({recipient:{id:uid},message:{text:answer}})});if(messageId)await this.pool.query('UPDATE chat_messages SET external_id=$2,channel=\'facebook\',sender_type=\'customer\' WHERE id=$1',[messageId,externalId]);await this.syncFacebookProfile(uid,c,cr);this.gateway.publish({type:'message.created',conversationId:conv});}return {ok:true};}
  async verifyWebhook(channel:string,id:string,mode:string,token:string,challenge:string){if(channel!=='facebook'||mode!=='subscribe')throw new BadRequestException('Webhook không hợp lệ');const r=await this.pool.query(`SELECT credentials_enc FROM channel_connections WHERE id=$1 AND channel='facebook' AND active`,[id]);if(!r.rowCount)throw new BadRequestException('Kết nối không tồn tại');if(token!==String(this.creds(r.rows[0].credentials_enc).verifyToken??''))throw new UnauthorizedException('Verify token không hợp lệ');return challenge;}
  async webhook(channel:string,id:string,p:any,sig?:string){if(channel!=='zalo')throw new BadRequestException('Kênh chưa hỗ trợ');const c=(await this.pool.query(`SELECT * FROM channel_connections WHERE id=$1 AND channel='zalo' AND active`,[id])).rows[0];if(!c)throw new BadRequestException('Kết nối không tồn tại');const cr=this.creds(c.credentials_enc);const raw=JSON.stringify(p);if(cr.oaSecretKey&&(!sig||!this.verify(sig,cr.appId??p?.app_id,raw,String(p?.timestamp??''),cr.oaSecretKey)))throw new UnauthorizedException('Webhook signature không hợp lệ');const eid=String(p?.message?.msg_id??p?.event_id??randomUUID());const saved=await this.pool.query(`INSERT INTO channel_webhook_events(id,connection_id,channel,external_event_id,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(channel,external_event_id) DO NOTHING RETURNING id`,[randomUUID(),id,channel,eid,JSON.stringify(p)]);if(!saved.rowCount)return {ok:true,duplicate:true};if(p?.event_name==='user_send_text'){const conv=await this.ingest(c,p);if(conv)await this.reply(c,p,conv);}return {ok:true,duplicate:false};}
  private async syncZaloProfile(uid:string,c:any){try{const cr=this.creds(c.credentials_enc);let token=String(cr.accessToken??'');if(!token&&cr.refreshToken){const tokenRes=await fetch('https://oauth.zaloapp.com/v4/oa/access_token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',app_id:String(cr.appId??''),refresh_token:String(cr.refreshToken),app_secret:String(cr.appSecret??'')})});const tokenData:any=await tokenRes.json().catch(()=>({}));if(tokenRes.ok&&tokenData.access_token)token=String(tokenData.access_token);else console.warn('[ZaloProfile] refresh token failed',tokenRes.status,tokenData);}if(!token){console.warn('[ZaloProfile] missing access token',uid);return;}const profileUrl=`https://openapi.zalo.me/v2.0/oa/getprofile?data=${encodeURIComponent(JSON.stringify({user_id:uid}))}`;const response=await fetch(profileUrl,{headers:{access_token:token}});const data:any=await response.json().catch(()=>({}));if(!response.ok||Number(data.error??0)!==0){console.warn('[ZaloProfile] getprofile failed',response.status,data);return;}const profile=data.data??{};const avatarUrl=String(profile.avatar??profile.avatars?.['240']??profile.avatars?.['120']??'');const identity=`zalo:${uid}`;const contact=(await this.pool.query(`SELECT c.id FROM contact_identities i JOIN contacts c ON c.id=i.contact_id WHERE i.channel='zalo' AND i.external_id=$1`,[identity])).rows[0];if(!contact)return;await this.pool.query(`UPDATE contacts SET name=COALESCE(NULLIF($2,''),name),metadata=metadata||$3::jsonb,updated_at=NOW() WHERE id=$1`,[contact.id,String(profile.display_name??''),JSON.stringify(avatarUrl?{avatarUrl,zaloUserId:uid}:{zaloUserId:uid})]);}catch{} }
  private async ingest(c:any,p:any):Promise<string|null>{const uid=String(p.user_id_by_app??p.sender?.id??'');const text=String(p.message?.text??'').trim();if(!uid||!text||!c.collection_slug)return null;const identity=`zalo:${uid}`;let contact=(await this.pool.query(`SELECT c.id FROM contact_identities i JOIN contacts c ON c.id=i.contact_id WHERE i.channel='zalo' AND i.external_id=$1`,[identity])).rows[0]?.id;if(!contact){contact=randomUUID();await this.pool.query(`INSERT INTO contacts(id,tenant_id,anonymous,metadata) VALUES($1,$2,TRUE,$3)`,[contact,c.tenant_id,JSON.stringify({source:'zalo'})]);await this.pool.query(`INSERT INTO contact_identities(id,contact_id,channel,external_id) VALUES($1,$2,'zalo',$3)`,[randomUUID(),contact,identity]);}await this.syncZaloProfile(uid,c);let conv=(await this.pool.query(`SELECT id FROM chat_conversations WHERE collection_slug=$1 AND channel='zalo' AND user_ref=$2 AND status <> 'closed' ORDER BY updated_at DESC LIMIT 1`,[c.collection_slug,uid])).rows[0]?.id;if(!conv){conv=randomUUID();await this.pool.query(`INSERT INTO chat_conversations(id,collection_slug,user_ref,channel,contact_id) VALUES($1,$2,$3,'zalo',$4)`,[conv,c.collection_slug,uid,contact]);this.gateway.publish({type:'conversation.created',conversationId:conv});}return conv;}
  private async reply(c:any,p:any,conv:string){const uid=String(p.user_id_by_app??p.sender?.id??'');const text=String(p.message?.text??'').trim();const mode=(await this.pool.query(`SELECT handover_mode FROM chat_conversations WHERE id=$1`,[conv])).rows[0]?.handover_mode;const rt=await this.settings.runtime(c.collection_slug);if(!rt?.difyAppKey)return;let answer='';let messageId:string|null=null;for await(const e of this.chat.chat({slug:c.collection_slug,difyAppKey:rt.difyAppKey,query:text,conversationId:conv,userRef:uid,channel:'zalo',citationMinSimilarity:rt.citationMinSimilarity,followUps:false},new AbortController().signal))if(e.type==='done'){messageId=e.messageId;answer=(await this.pool.query(`SELECT answer FROM chat_messages WHERE id=$1`,[e.messageId])).rows[0]?.answer??'';}if(answer)await this.send(uid,answer,c.credentials_enc);if(messageId)await this.pool.query('UPDATE chat_messages SET external_id=$2,channel=\'zalo\',sender_type=\'customer\' WHERE id=$1',[messageId,String(p?.message?.msg_id??p?.event_id??randomUUID())]);this.gateway.publish({type:'message.created',conversationId:conv});}
  private async send(uid:string,text:string,enc:string){const c=this.creds(enc);let token=c.accessToken;if(!token&&c.refreshToken){const r=await fetch('https://oauth.zaloapp.com/v4/oa/access_token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',app_id:String(c.appId),refresh_token:String(c.refreshToken),app_secret:String(c.appSecret)})});const d:any=await r.json();if(!r.ok||!d.access_token)throw new BadRequestException('Không lấy được Zalo access token');token=d.access_token;}const r=await fetch('https://openapi.zalo.me/v3.0/oa/message/cs',{method:'POST',headers:{access_token:token,'content-type':'application/json'},body:JSON.stringify({recipient:{user_id:uid},message:{text}})});const d:any=await r.json();if(!r.ok||String(d.error??'0')!=='0')throw new BadRequestException(`Zalo gửi tin thất bại: ${d.message??d.error??r.status}`);}
  async publicMessage(key:string,id:string,body:any){if(!key)throw new UnauthorizedException('Thiếu API key');const hash=createHash('sha256').update(key).digest('hex');const k=await this.pool.query(`SELECT id,tenant_id,scopes FROM integration_api_keys WHERE key_hash=$1 AND active AND (expires_at IS NULL OR expires_at>NOW())`,[hash]);if(!k.rowCount||!k.rows[0].scopes.includes('message:send'))throw new UnauthorizedException('API key không hợp lệ');const text=String(body?.content??'').trim();if(!text)throw new BadRequestException('content is required');const r=await this.pool.query(`INSERT INTO chat_messages(id,conversation_id,collection_slug,query,answer,status,sender_type) SELECT $1,c.id,c.collection_slug,'',$2,'done','agent' FROM chat_conversations c JOIN collections col ON col.slug=c.collection_slug WHERE c.id=$3 AND c.status <> 'closed' AND col.tenant_id=$4 RETURNING *`,[randomUUID(),text,id,k.rows[0].tenant_id]);if(!r.rowCount)throw new BadRequestException('Conversation không tồn tại hoặc đã đóng');return r.rows[0];}
}














