import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig)
  // For the tests: the page is hydrated, and a click now is not lost.
  .then(() => document.body.setAttribute('data-ready', ''))
  .catch((err) => console.error(err));
