import { Page, Card, CardBody } from './components';
import { PlutoMark } from './PlutoMark';
import { usePlutoLanguage } from './language';

/**
 * What a non-admin sees instead of the request form while maintenance is on.
 *
 * Built from our own furniture and nothing else — no colour literals — so it
 * follows the picked potion. A maintenance screen that ignored the theme would
 * look like an error page from another application, which is exactly the wrong
 * impression: nothing is broken.
 *
 * It fills the content area rather than sitting as a short card under the
 * header: this is the whole answer to "can I file a request right now", not a
 * notice attached to a page that still has something else on it.
 *
 * The Hebrew line is the joke. Pluto is in retrograde, so the platform is
 * resting; astrology is as good an explanation as most incident reports.
 */
export function MaintenancePage() {
  const { isHebrew, t } = usePlutoLanguage();
  return (
    <Page>
      <div className="sc-maint">
        <Card className="sc-maint-card">
          <CardBody>
            <div className="sc-empty sc-maint-empty">
              <PlutoMark />
              <div className="sc-empty-title">{t('Maintenance')}</div>
              {isHebrew && (
                <p className="sc-muted" lang="he" dir="rtl">
                  פלוטו בנסיגה...
                </p>
              )}
              <p className="sc-muted sc-empty-hint">
                {t(
                  'New requests are paused while the platform is being worked on. Anything already filed is unaffected.',
                )}
              </p>
            </div>
          </CardBody>
        </Card>
      </div>
    </Page>
  );
}
