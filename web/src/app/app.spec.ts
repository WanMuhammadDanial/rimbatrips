import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { explain } from './api';
import { Auth, authInterceptor, safePath } from './auth';
import { ConfigService } from './config';

describe('safety details', () => {
  it('only returns to paths inside the site', () => {
    expect(safePath('/my-trips')).toBe('/my-trips');
    for (const v of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', undefined, 5]) expect(safePath(v)).toBe('/');
  });

  it('sends the token to our API only', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
      { provide: ConfigService, useValue: { value: { api: 'https://api.test', login: { local: true } } } },
      { provide: Auth, useValue: { token: async () => 'Bearer abc' } }] });
    const http = TestBed.inject(HttpClient), ctl = TestBed.inject(HttpTestingController);
    for (const url of ['https://api.test/my/bookings', 'https://api.test.evil.example/x']) http.get(url).subscribe();
    await new Promise((r) => setTimeout(r));
    expect(ctl.expectOne('https://api.test/my/bookings').request.headers.get('authorization')).toBe('Bearer abc');
    expect(ctl.expectOne('https://api.test.evil.example/x').request.headers.has('authorization')).toBe(false);
  });

  it('shows our own messages and hides technical ones', () => {
    expect(explain(new HttpErrorResponse({ status: 409, error: { error: { message: 'Not enough seats.' } } }))).toBe('Not enough seats.');
    expect(explain(new HttpErrorResponse({ status: 500, error: 'stack trace' }))).not.toContain('stack');
  });
});
