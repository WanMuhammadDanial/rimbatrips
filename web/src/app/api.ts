import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, retry, throwError, timer } from 'rxjs';
import { ConfigService } from './config';

export type Tour = { id: string; name: string; summary: string; price: number };
export type Departure = { date: string; left: number };
export type Booking = { id: string; tourId: string; tourName: string; date: string; seats: number; total: number; status: 'CONFIRMED' | 'CANCELLED' };

/** Too busy or unreachable: worth another try. Anything else is a real answer. */
const again = { count: 2, delay: (e: HttpErrorResponse, n: number) => ([0, 429, 503].includes(e.status) ? timer(300 * 2 ** n + Math.random() * 200) : throwError(() => e)) };

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly base = inject(ConfigService).value.api;

  tours = () => firstValueFrom(this.http.get<Tour[]>(`${this.base}/tours`).pipe(retry(again)));
  dates = (id: string) => firstValueFrom(this.http.get<Departure[]>(`${this.base}/tours/${encodeURIComponent(id)}/dates`).pipe(retry(again)));
  mine = () => firstValueFrom(this.http.get<Booking[]>(`${this.base}/my/bookings`).pipe(retry(again)));
  cancel = (id: string) => firstValueFrom(this.http.delete<Booking>(`${this.base}/my/bookings/${encodeURIComponent(id)}`).pipe(retry(again)));
  /** Safe to repeat: the same key always means the same booking. */
  book = (key: string, body: { tourId: string; date: string; seats: number }) =>
    firstValueFrom(this.http.post<Booking>(`${this.base}/bookings`, body, { headers: { 'idempotency-key': key } }).pipe(retry(again)));
}

export function explain(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 401) return 'Your login has ended. Please log in again.';
    if (e.status === 0) return 'We could not reach the server. Check your connection and try again.';
    const text = e.error?.error?.message;
    if (typeof text === 'string') return text;
  }
  return 'Something went wrong on our side. Please try again in a minute.';
}
