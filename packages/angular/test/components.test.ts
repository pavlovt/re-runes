import { DeferBlockBehavior } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { BadgeHost, Host } from './sources/components';

describe('components that use runes beside a two-way binding and @defer', () => {
  it('a two-way binding to a rune field goes both ways, and a deferred block follows the state', async () => {
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Playthrough });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (id: string) => el.querySelector(id)?.textContent;
    expect(text('#step')).toBe('step 1');
    expect(text('#double')).toBe('2');
    expect(text('#label')).toBe('odd');

    (el.querySelector('#step') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(fixture.componentInstance.count).toBe(2);
    expect(text('#double')).toBe('4');
    expect(text('#label')).toBe('even');

    fixture.componentInstance.count = 7;
    await fixture.whenStable();
    expect(text('#step')).toBe('step 7');
    expect(text('#label')).toBe('odd');
  });

  it('an @Input() on a rune field takes the value that is bound, and what is derived from it follows', async () => {
    const fixture = TestBed.createComponent(BadgeHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#badge')?.textContent).toBe('3 doubled is 6');
    fixture.componentInstance.n = 5;
    await fixture.whenStable();
    expect(el.querySelector('#badge')?.textContent).toBe('5 doubled is 10');
  });
});
