import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { InjectPool } from '../../db/db.module';
@Injectable()
export class EngagementService {
  constructor(@InjectPool() private readonly pool:Pool) {}
  async webhook(channel:string,connectionId:string,payload:any) { if(!['zalo','facebook','telegram'].includes(channel)) throw new BadRequestException('Kênh không hỗ trợ'); const id=payload?.event_id??payload?.update_id??randomUUID(); const r=await this.pool.query(`INSERT INTO channel_webhook_events(id,connection_id,channel,external_event_id,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(channel,external_event_id) DO NOTHING RETURNING id`,[randomUUID(),connectionId,channel,String(id),JSON.stringify(payload)]); return {ok:true,duplicate:!r.rowCount}; }
  async publicMessage(key:string,id:string,body:any) { if(!key) throw new UnauthorizedException('Thiếu API key'); const hash=createHash('sha256').update(key).digest('hex'); const k=await this.pool.query(`SELECT id,tenant_id,scopes FROM integration_api_keys WHERE key_hash=$1 AND active AND (expires_at IS NULL OR expires_at>NOW())`,[hash]); if(!k.rowCount||!k.rows[0].scopes.includes('message:send')) throw new UnauthorizedException('API key không hợp lệ'); const text=String(body?.content??'').trim(); if(!text) throw new BadRequestException('content is required'); const r=await this.pool.query(`INSERT INTO chat_messages(id,conversation_id,collection_slug,query,answer,status,sender_type) SELECT $1,c.id,c.collection_slug,'',$2,'done','agent' FROM chat_conversations c JOIN collections col ON col.slug=c.collection_slug WHERE c.id=$3 AND col.tenant_id=$4 RETURNING *`,[randomUUID(),text,id,k.rows[0].tenant_id]); if(!r.rowCount) throw new BadRequestException('Conversation không tồn tại'); await this.pool.query(`UPDATE integration_api_keys SET last_used_at=NOW() WHERE id=$1`,[k.rows[0].id]); return r.rows[0]; }
}
