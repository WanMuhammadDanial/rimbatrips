import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from './auth';

@Component({
  selector: 'app-root', imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="top"><a class="logo" routerLink="/">RimbaTrips</a>
      <nav><a routerLink="/my-trips" routerLinkActive="on">My trips</a>
        @if (auth.user(); as u) { <button class="link" (click)="auth.logout()" [title]="'Logged in as ' + u.name">Log out</button> }
        @else { <button class="link" (click)="auth.login()">Log in</button> }</nav></header>
    <router-outlet />
    <footer>RimbaTrips is a made-up company, built to learn AWS.</footer>`,
})
export class App { protected readonly auth = inject(Auth); }
