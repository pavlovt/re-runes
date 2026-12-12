import '@angular/compiler';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';

getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

import { provideZonelessChangeDetection } from '@angular/core';
import { beforeEach } from 'vitest';

beforeEach(() => {
  getTestBed().resetTestingModule();
  getTestBed().configureTestingModule({ providers: [provideZonelessChangeDetection()] });
});
