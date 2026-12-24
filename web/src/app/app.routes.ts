import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { mustLogIn } from './auth';
import { ConfigService } from './config';
import { LoginDonePage, LoginLocalPage, MyTripsPage, NotFoundPage, TourPage, ToursPage } from './pages';

export const routes: Routes = [
  { path: '', component: ToursPage, title: 'RimbaTrips' },
  { path: 'tours/:id', component: TourPage, title: 'Book a trip | RimbaTrips' },
  { path: 'my-trips', component: MyTripsPage, canActivate: [mustLogIn], title: 'My trips | RimbaTrips' },
  { path: 'login/done', component: LoginDonePage, title: 'RimbaTrips' },
  { path: 'login/local', component: LoginLocalPage, canMatch: [() => 'local' in inject(ConfigService).value.login], title: 'RimbaTrips' },
  { path: '**', component: NotFoundPage, title: 'Not found | RimbaTrips' },
];
