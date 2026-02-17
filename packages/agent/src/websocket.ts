import type { AgentConfig } from './config.js';
import type { SqliteStore } from './sqlite-store.js';

/**
 * WebSocket client for connecting the local agent to the cloud SaaS backend.
 * Handles:
 * - Agent registration and heartbeat
 * - Keyword DB sync (bidirectional)
 * - Audit event reporting
 */

export interface CloudConnection {
  url: string;
  token: string;  // Auth token from Supabase
  teamId: string;
}

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface SyncMessage {
  type: 'sync_mappings' | 'heartbeat' | 'audit_event' | 'mapping_update';
  payload: any;
}

export class CloudWebSocket {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private connection: CloudConnection | null = null;
  private store: SqliteStore;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;

  constructor(store: SqliteStore) {
    this.store = store;
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  /**
   * Connect to the cloud backend.
   */
  async connect(connection: CloudConnection): Promise<void> {
    this.connection = connection;
    this.status = 'connecting';

    try {
      const wsUrl = connection.url.replace(/^http/, 'ws') + '/agent-ws';
      this.ws = new WebSocket(wsUrl);
      // Note: Browser WebSocket doesn't support custom headers.
      // Auth is handled via the first message after connection.

      this.ws.onopen = () => {
        this.status = 'connected';
        this.reconnectAttempts = 0;
        console.log('[cloud] Connected to cloud backend');
        // Send auth as first message since WebSocket doesn't support custom headers
        this.send({
          type: 'heartbeat',
          payload: {
            token: connection.token,
            teamId: connection.teamId,
            mappingCount: this.store.getMappingCount(),
            timestamp: new Date().toISOString(),
          },
        });
        this.startHeartbeat();
        this.syncMappings();
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event.data.toString());
      };

      this.ws.onclose = () => {
        this.status = 'disconnected';
        this.stopHeartbeat();
        this.scheduleReconnect();
      };

      this.ws.onerror = (error) => {
        this.status = 'error';
        console.error('[cloud] WebSocket error:', error);
      };
    } catch (error) {
      this.status = 'error';
      console.error('[cloud] Failed to connect:', error);
    }
  }

  disconnect(): void {
    this.stopHeartbeat();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.status = 'disconnected';
  }

  /**
   * Send an audit event to the cloud.
   */
  sendAuditEvent(event: {
    action: string;
    provider: string;
    entitiesDetected: number;
    entitiesObfuscated: number;
    model?: string;
  }): void {
    this.send({
      type: 'audit_event',
      payload: { ...event, timestamp: new Date().toISOString() },
    });
  }

  /**
   * Send a new mapping to the cloud for team sync.
   */
  sendMappingUpdate(mapping: {
    entityType: string;
    originalValue: string;
    token: string;
    detectedBy: string;
  }): void {
    this.send({
      type: 'mapping_update',
      payload: mapping,
    });
  }

  private send(message: SyncMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  private handleMessage(data: string): void {
    try {
      const message: SyncMessage = JSON.parse(data);

      switch (message.type) {
        case 'sync_mappings':
          this.handleSyncMappings(message.payload);
          break;
        case 'mapping_update':
          this.handleMappingUpdate(message.payload);
          break;
      }
    } catch (error) {
      console.error('[cloud] Failed to parse message:', error);
    }
  }

  private handleSyncMappings(payload: { mappings: any[] }): void {
    // Merge cloud mappings into local store
    for (const mapping of payload.mappings) {
      const existing = this.store.getMapping(mapping.originalValue, mapping.entityType);
      if (!existing) {
        this.store.saveMapping(
          mapping.originalValue,
          mapping.entityType,
          mapping.token,
          mapping.detectedBy
        );
      }
    }
    console.log(`[cloud] Synced ${payload.mappings.length} mappings from cloud`);
  }

  private handleMappingUpdate(payload: {
    entityType: string;
    originalValue: string;
    token: string;
    detectedBy: string;
  }): void {
    const existing = this.store.getMapping(payload.originalValue, payload.entityType as any);
    if (!existing) {
      this.store.saveMapping(
        payload.originalValue,
        payload.entityType as any,
        payload.token,
        payload.detectedBy as any
      );
    }
  }

  private syncMappings(): void {
    const mappings = this.store.getAllMappings();
    this.send({
      type: 'sync_mappings',
      payload: { mappings },
    });
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      this.send({
        type: 'heartbeat',
        payload: {
          mappingCount: this.store.getMappingCount(),
          timestamp: new Date().toISOString(),
        },
      });
    }, 30000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[cloud] Max reconnect attempts reached');
      return;
    }

    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    this.reconnectAttempts++;

    this.reconnectTimeout = setTimeout(() => {
      if (this.connection) {
        console.log(`[cloud] Reconnecting (attempt ${this.reconnectAttempts})...`);
        this.connect(this.connection);
      }
    }, delay);
  }
}
