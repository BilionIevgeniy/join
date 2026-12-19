import { describe, expect, it } from 'vitest';
import { downloadName } from './download-name';

const PNG = 'data:image/png;base64,AA==';
const JPEG = 'data:image/jpeg;base64,AA==';

describe('downloadName', () => {
  it.each([
    ['photo.png', PNG, 'photo.png'],
    ['Urlaub Köln (2).jpeg', JPEG, 'Urlaub Köln (2).jpg'],
    ['invoice.exe', PNG, 'invoice.png'],
    ['invoice.png.exe', PNG, 'invoice_png.png'],
    ['../../evil.sh', PNG, '_evil.png'],
    ['.htaccess', PNG, 'image.png'],
    ['', JPEG, 'image.jpg'],
    ['page.html', 'data:text/html;base64,AA==', 'page.bin'],
  ])('saves "%s" as an image of its real type', (name, data, expected) => {
    expect(downloadName(name, data)).toBe(expected);
  });

  it('limits the length', () => {
    expect(downloadName('x'.repeat(500), PNG)).toHaveLength(104);
  });
});
