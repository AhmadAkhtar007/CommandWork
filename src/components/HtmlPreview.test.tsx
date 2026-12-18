import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { sealHtml } from '@/lib/seal-html';
import { HtmlPreview } from './HtmlPreview';

describe('HTML preview', () => {
  afterEach(cleanup);

  it('shows the page in a sealed frame, and switches to its code', () => {
    render(<HtmlPreview name="report.html" content="<html><head></head><body><h1>Q3</h1></body></html>" />);
    const frame = screen.getByTitle('Preview of report.html');
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('srcdoc')).toContain('<h1>Q3</h1>');
    fireEvent.click(screen.getByRole('radio', { name: 'Code' }));
    expect(screen.queryByTitle('Preview of report.html')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Preview' }));
    expect(screen.getByTitle('Preview of report.html')).toBeInTheDocument();
  });

  it('blocks the network and other files, inside the head', () => {
    const sealed = sealHtml('<!doctype html><html><head><title>x</title></head><body></body></html>');
    expect(sealed.indexOf("default-src 'none'")).toBeGreaterThan(sealed.indexOf('<head>'));
    expect(sealed.indexOf("default-src 'none'")).toBeLessThan(sealed.indexOf('<title>'));
    expect(sealHtml('<p>bare</p>')).toMatch(/^<meta http-equiv="Content-Security-Policy"/);
  });
});
