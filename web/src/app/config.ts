import { Injectable } from '@angular/core';

export type AppConfig = { stage: string; api: string; login: { authority: string; clientId: string; domain: string } | { local: true } };

/** Read once at start from /config.json, so the same build runs in dev, prod and on a laptop. */
@Injectable({ providedIn: 'root' })
export class ConfigService {
  value!: AppConfig;
  async load() {
    const r = await fetch('/config.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('config.json is missing');
    this.value = await r.json();
  }
}
