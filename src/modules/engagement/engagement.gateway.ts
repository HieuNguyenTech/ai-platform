import { Injectable } from '@nestjs/common';
import { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
export type EngagementEvent = { type: 'conversation.created' | 'message.created'; conversationId: string; data?: unknown };
@Injectable()
export class EngagementGateway {
  private wss?: WebSocketServer;
  attach(server: HttpServer) { this.wss = new WebSocketServer({ noServer: true }); server.on('upgrade', (req, socket, head) => { if (new URL(req.url ?? '/', 'http://localhost').pathname !== '/api/v1/admin/engagement/ws') return; this.wss!.handleUpgrade(req, socket, head, ws => this.wss!.emit('connection', ws, req)); }); }
  publish(event: EngagementEvent) { const payload = JSON.stringify(event); this.wss?.clients.forEach(c => { if (c.readyState === WebSocket.OPEN) c.send(payload); }); }
}
