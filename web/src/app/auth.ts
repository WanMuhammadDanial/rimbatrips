import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { CanActivateFn } from '@angular/router';
import { from, switchMap } from 'rxjs';
import type { UserManager } from 'oidc-client-ts';
import { ConfigService } from './config';

type Person = { name: string };

/**
 * Login through the Cognito page with "authorization code + PKCE": this app never sees the password.
 * On a laptop (config.login.local) it uses a pretend token, which the real API refuses.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly config = inject(ConfigService);
  private manager?: UserManager;
  private readonly person = signal<Person | null>(null);
  readonly user = this.person.asReadonly();
  readonly loggedIn = computed(() => this.person() !== null);

  /** Called once at start. A visitor without a login still sees the tours, so problems here never stop the app. */
  async start() {
    const login = this.config.value.login;
    if ('local' in login) { const name = sessionStorage.getItem('local-user'); if (name) this.person.set({ name }); return; }
    const { UserManager, WebStorageStateStore } = await import('oidc-client-ts');
    this.manager = new UserManager({
      authority: login.authority, client_id: login.clientId, response_type: 'code', scope: 'openid email',
      redirect_uri: location.origin + '/login/done', automaticSilentRenew: true,
      userStore: new WebStorageStateStore({ store: sessionStorage }),   // gone when the tab closes
    });
    const show = (u: { expired?: boolean; profile: { email?: string } } | null) => this.person.set(u && !u.expired ? { name: u.profile.email ?? 'you' } : null);
    this.manager.events.addUserLoaded(show);
    this.manager.events.addUserUnloaded(() => show(null));
    this.manager.events.addAccessTokenExpired(() => show(null));
    try { show(await this.manager.getUser()); } catch { show(null); }
  }

  async login(returnTo = location.pathname + location.search) {
    if (!this.manager) { location.assign('/login/local?to=' + encodeURIComponent(returnTo)); return; }
    await this.manager.signinRedirect({ state: returnTo });
  }

  loginLocal(name: string) { sessionStorage.setItem('local-user', name); this.person.set({ name }); }

  /** Back from the login page. Returns where the visitor was. */
  async finish(): Promise<string> {
    const user = await this.manager?.signinRedirectCallback();
    return safePath(user?.state);
  }

  async logout() {
    sessionStorage.removeItem('local-user');
    const login = this.config.value.login;
    this.person.set(null);
    if ('local' in login) { location.assign('/'); return; }
    await this.manager?.removeUser();
    // Cognito has its own logout address and is not part of the OpenID standard here.
    location.assign(`${login.domain}/logout?client_id=${encodeURIComponent(login.clientId)}&logout_uri=${encodeURIComponent(location.origin + '/')}`);
  }

  async token(): Promise<string | null> {
    if (!this.manager) return this.person() ? 'local ' + this.person()!.name : null;
    const user = await this.manager.getUser();
    return user && !user.expired ? 'Bearer ' + user.access_token : null;
  }
}

/** Only paths inside this site: "//evil.example" and full addresses become "/". */
export const safePath = (value: unknown) => (typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : '/');

/** Sends the token to our API and to nobody else. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth), api = inject(ConfigService).value.api;
  if (!req.url.startsWith(api + '/')) return next(req);
  return from(auth.token()).pipe(switchMap((t) => next(t ? req.clone({ setHeaders: { authorization: t } }) : req)));
};

export const mustLogIn: CanActivateFn = (_route, state) => {
  const auth = inject(Auth);
  if (auth.loggedIn()) return true;
  void auth.login(state.url);
  return false;
};
