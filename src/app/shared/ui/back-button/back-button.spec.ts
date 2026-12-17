import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackButton } from './back-button';

describe('BackButton', () => {
  let back: ReturnType<typeof vi.spyOn>;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BackButton], providers: [provideRouter([])] });
    back = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => undefined);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => vi.unstubAllGlobals());

  function click(): void {
    const fixture = TestBed.createComponent(BackButton);
    fixture.nativeElement.querySelector('button').click();
  }

  it('goes one step back when this tab has an earlier JOIN page', () => {
    vi.stubGlobal('navigation', { canGoBack: true });
    click();

    expect(back).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['the page was opened directly', { canGoBack: false }],
    ['the browser cannot tell', undefined],
  ])('leads to the start page when %s', (_case, navigation) => {
    vi.stubGlobal('navigation', navigation);
    click();

    expect(navigate).toHaveBeenCalledWith('/');
    expect(back).not.toHaveBeenCalled();
  });
});
