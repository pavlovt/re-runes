import { Component, ChangeDetectionStrategy } from '@angular/core';
import { $derived } from '@re-runes/angular';
import { MediaQuery, ReactiveDate, ReactiveMap, persisted, searchParam } from '@re-runes/angular/reactivity';
import { innerWidth } from '@re-runes/angular/reactivity/window';

/** Reactive built-ins and values from the browser: the server gives their fallbacks. */
@Component({
  selector: 'app-browser',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p id="wide">{{ wide.current }}</p>
    <p id="width">{{ width.current ?? 'server' }}</p>
    <p id="time">{{ date.getTime() }}</p>
    <button id="time-add" (click)="date.setTime(date.getTime() + 1)">+1</button>
    <p id="map">{{ entries }}</p>
    <button id="map-add" (click)="map.set('k' + map.size, 1)">add</button>
    <p id="saved">{{ saved.current.clicks }}</p>
    <button id="saved-add" (click)="saved.current.clicks = saved.current.clicks + 1">save</button>
    <p id="tab">{{ tab.current }}</p>
    <button id="tab-set" (click)="tab.current = 'two'">two</button>
  `,
})
export class Browser {
  wide = new MediaQuery('(min-width: 800px)', false);
  width = innerWidth;
  date = new ReactiveDate(1000);
  map = new ReactiveMap<string, number>();
  saved = persisted('example-angular', { clicks: 0 });
  tab = searchParam('tab', { default: 'one', parse: (s: string) => s });
  entries = $derived([...this.map.keys()].join());
}
