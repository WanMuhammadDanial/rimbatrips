import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, Booking, Departure, explain, Tour } from './api';
import { Auth, safePath } from './auth';

@Component({
  selector: 'app-tours', imports: [RouterLink, CurrencyPipe],
  template: `
    <section class="hero">
      <svg viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="640" cy="150" r="60" class="sun"/><path class="m1" d="M0 320V230l150-60 130 40 180-130 70 25 60-45 75 40 60-20 170 130 150-50 155 60v100z"/>
        <path class="m2" d="M0 320v-40l210-55 190 45 230-60 260 70 310-50v90z"/></svg>
      <div><h1>Small groups, big mountains</h1><p>Climb, dive and drift through Sabah with local guides.</p></div>
    </section>
    <main>
      <h2>Trips</h2>
      @if (error()) { <p class="alert" role="alert">{{ error() }}</p> }
      @else if (!tours()) { <p class="muted" role="status">Loading trips…</p> }
      <ul class="tours">
        @for (t of tours(); track t.id) {
          <li><a [routerLink]="['/tours', t.id]"><strong>{{ t.name }}</strong><span>{{ t.summary }}</span><b>{{ t.price | currency: 'MYR' : 'RM ' : '1.0-0' }} <small>per person</small></b></a></li>
        } @empty { @if (tours()) { <li class="muted">No trips yet. In dev, run the seed script.</li> } }
      </ul>
    </main>`,
})
export class ToursPage {
  readonly tours = signal<Tour[] | null>(null);
  readonly error = signal('');
  constructor() { inject(Api).tours().then((t) => this.tours.set(t), (e) => this.error.set(explain(e))); }
}

@Component({
  selector: 'app-tour', imports: [RouterLink, FormsModule, CurrencyPipe, DatePipe],
  template: `
    <main class="narrow">
      <p><a routerLink="/">All trips</a></p>
      @if (done(); as b) {
        <section class="done" role="status"><h1>You are going</h1><p>{{ b.tourName }}, {{ b.date | date: 'EEEE d MMMM y' }}, {{ b.seats }} {{ b.seats === 1 ? 'seat' : 'seats' }}. Our guide is being told now.</p>
          <a class="btn" routerLink="/my-trips">See my trips</a></section>
      } @else if (tour(); as t) {
        <h1>{{ t.name }}</h1><p class="lead">{{ t.summary }}</p>
        <form (ngSubmit)="book()">
          <fieldset [disabled]="busy()">
            <legend>Choose a date</legend>
            @for (d of dates(); track d.date) {
              <label class="date" [class.full]="d.left === 0"><input type="radio" name="date" [value]="d.date" [ngModel]="date()" (ngModelChange)="date.set($event)" [disabled]="d.left === 0">
                <span>{{ d.date | date: 'EEE d MMM y' }}</span><small>{{ d.left === 0 ? 'Sold out' : d.left + ' left' }}</small></label>
            } @empty { <p>No open dates.</p> }
            <label class="seats">Seats <select name="seats" [ngModel]="seats()" (ngModelChange)="seats.set(+$event)">@for (n of choices(); track n) { <option [value]="n">{{ n }}</option> }</select></label>
          </fieldset>
          @if (error()) { <p class="alert" role="alert">{{ error() }}</p> }
          <div class="pay"><b>{{ t.price * seats() | currency: 'MYR' : 'RM ' : '1.0-0' }}</b>
            @if (auth.loggedIn()) { <button class="btn" [disabled]="busy() || !date()">{{ busy() ? 'Booking…' : 'Book' }}</button> }
            @else { <button type="button" class="btn" (click)="auth.login()">Log in to book</button> }</div>
        </form>
      } @else if (error()) { <p class="alert" role="alert">{{ error() }}</p> } @else { <p class="muted" role="status">Loading…</p> }
    </main>`,
})
export class TourPage {
  readonly id = input.required<string>();
  protected readonly auth = inject(Auth);
  private readonly api = inject(Api);
  readonly tour = signal<Tour | null>(null);
  readonly dates = signal<Departure[]>([]);
  readonly date = signal('');
  readonly seats = signal(1);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly done = signal<Booking | null>(null);
  readonly choices = computed(() => { const left = this.dates().find((d) => d.date === this.date())?.left ?? 6; return Array.from({ length: Math.min(6, left) }, (_, i) => i + 1); });
  /** One key per choice. A second press sends the same key, so it cannot become a second booking. */
  private readonly key = computed(() => { this.date(); this.seats(); return crypto.randomUUID(); });

  constructor() {
    effect(() => { void this.load(this.id()); });
    effect(() => { const max = this.choices().length; if (this.seats() > max && max > 0) this.seats.set(max); });
  }
  private async load(id: string) {
    try {
      const [tours, dates] = await Promise.all([this.api.tours(), this.api.dates(id)]);
      this.tour.set(tours.find((t) => t.id === id) ?? null); this.dates.set(dates);
    } catch (e) { this.error.set(explain(e)); }
  }
  async book() {
    if (this.busy() || !this.date()) return;
    this.busy.set(true); this.error.set('');
    try { this.done.set(await this.api.book(this.key(), { tourId: this.id(), date: this.date(), seats: this.seats() })); }
    catch (e) { this.error.set(explain(e)); this.api.dates(this.id()).then((d) => this.dates.set(d), () => undefined); }
    finally { this.busy.set(false); }
  }
}

@Component({
  selector: 'app-my-trips', imports: [RouterLink, CurrencyPipe, DatePipe],
  template: `
    <main class="narrow"><h1>My trips</h1>
      @if (error()) { <p class="alert" role="alert">{{ error() }}</p> }
      @if (!trips() && !error()) { <p class="muted" role="status">Loading…</p> }
      <ul class="trips">
        @for (b of trips(); track b.id) {
          <li [class.off]="b.status === 'CANCELLED'"><div><strong>{{ b.tourName }}</strong><span>{{ b.date | date: 'EEE d MMM y' }}, {{ b.seats }} {{ b.seats === 1 ? 'seat' : 'seats' }}, {{ b.total | currency: 'MYR' : 'RM ' : '1.0-0' }}</span></div>
            @if (b.status === 'CANCELLED') { <em>Cancelled</em> }
            @else if (asking() === b.id) { <span class="ask"><button class="btn danger" [disabled]="busy()" (click)="cancel(b)">Yes, cancel</button><button class="btn plain" (click)="asking.set('')">Keep it</button></span> }
            @else { <button class="btn plain" (click)="asking.set(b.id)">Cancel trip</button> }</li>
        } @empty { @if (trips()) { <li>You have no trips yet. <a routerLink="/">Find one</a></li> } }
      </ul>
    </main>`,
})
export class MyTripsPage {
  private readonly api = inject(Api);
  readonly trips = signal<Booking[] | null>(null);
  readonly asking = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  constructor() { this.api.mine().then((t) => this.trips.set(t), (e) => this.error.set(explain(e))); }
  async cancel(b: Booking) {
    this.busy.set(true); this.error.set('');
    try { const now = await this.api.cancel(b.id); this.trips.update((l) => l!.map((x) => (x.id === b.id ? now : x))); this.asking.set(''); }
    catch (e) { this.error.set(explain(e)); } finally { this.busy.set(false); }
  }
}

@Component({ selector: 'app-login-done', imports: [RouterLink], template: `<main class="narrow">@if (failed()) { <h1>Login did not work</h1><p>Please try again.</p><a class="btn" routerLink="/">Back to the trips</a> } @else { <p role="status">Logging you in…</p> }</main>` })
export class LoginDonePage {
  readonly failed = signal(false);
  constructor() { const router = inject(Router); inject(Auth).finish().then((to) => router.navigateByUrl(to, { replaceUrl: true }), () => this.failed.set(true)); }
}

@Component({
  selector: 'app-login-local', imports: [FormsModule],
  template: `<main class="narrow"><h1>Pretend login</h1><p>Only on your own machine. Pick any name; no password.</p>
    <form (ngSubmit)="go()"><label class="seats">Name <input name="name" [(ngModel)]="name" pattern="[a-z]{2,20}" autocomplete="off"></label><button class="btn">Continue</button></form></main>`,
})
export class LoginLocalPage {
  readonly to = input<string>();
  name = 'aisha';
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  go() { if (/^[a-z]{2,20}$/.test(this.name)) { this.auth.loginLocal(this.name); void this.router.navigateByUrl(safePath(this.to())); } }
}

@Component({ selector: 'app-not-found', imports: [RouterLink], template: `<main class="narrow"><h1>This path ends here</h1><p>We could not find that page.</p><a class="btn" routerLink="/">Back to the trips</a></main>` })
export class NotFoundPage {}
