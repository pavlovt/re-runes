import { Routes } from '@angular/router';
import { Guard } from './guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', children: [] },
  { path: 'guard', component: Guard },
];
