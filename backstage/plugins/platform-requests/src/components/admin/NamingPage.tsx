import { Card, CardBody } from '@internal/plugin-platform-ui';
import { AdminSubPage } from './AdminChrome';
import { show } from './CoordinatesPage';

const ORDER = ['space', 'network', 'region', 'island', 'environment'];

export function NamingPage() {
  return (
    <AdminSubPage
      title="Naming conventions"
      subtitle="Tokens per coordinate, as /api/config/naming returns them"
    >
      {({ naming }) => (
        <Card>
          <CardBody>
            {naming.length ? (
              <div className="sc-table-wrap">
                <table className="sc-table">
                  <thead>
                    <tr>
                      <th>Level</th>
                      <th>Name</th>
                      <th>Tokens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...naming]
                      .sort(
                        (a, b) =>
                          ORDER.indexOf(a.level) - ORDER.indexOf(b.level) ||
                          a.name.localeCompare(b.name),
                      )
                      .map(t => (
                        <tr key={`${t.level}/${t.name}`}>
                          <td>{t.level}</td>
                          <td>{t.name}</td>
                          <td>
                            <code>{show(t.tokens)}</code>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="sc-muted">No naming tokens loaded.</div>
            )}
          </CardBody>
        </Card>
      )}
    </AdminSubPage>
  );
}
