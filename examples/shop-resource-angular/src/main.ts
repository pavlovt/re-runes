import { bootstrapApplication } from '@angular/platform-browser';
// The server comes first: the shop asks it as soon as it is made. The browser only: the server has no `window`.
import './mock-server';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
