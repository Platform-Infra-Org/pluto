import { renderToStaticMarkup } from 'react-dom/server';
import { ChatMessageContent } from './ChatMessageContent';

jest.mock('@internal/plugin-platform-ui', () => ({
  ...jest.requireActual('@internal/plugin-platform-ui'),
  usePlutoLanguage: () => ({ isHebrew: false, t: (s: string) => s }),
}));

test('request states in result tables use the shared state badge', () => {
  const html = renderToStaticMarkup(
    <ChatMessageContent
      text={
        '| ID | State |\n|---|---|\n| #45 | FAILED |\n| #43 | `SUCCEEDED` |\n| #9 | failed soon |'
      }
    />,
  );
  expect(html).toContain('sc-badge sc-badge-destructive');
  expect(html).toContain('sc-badge sc-badge-success');
  // Only exact state names are badged; other text renders as text.
  expect(html.match(/sc-badge /g)).toHaveLength(2);
});
