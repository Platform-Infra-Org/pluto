import { Link } from 'react-router-dom';
import { Card, CardBody } from '@internal/plugin-platform-ui';
import { AdminSubPage } from './AdminChrome';

export function ProjectsPage() {
  return (
    <AdminSubPage title="Projects">
      {({ projects }) => (
        <Card>
          <CardBody>
            {projects.length ? (
              <ul className="sc-settings-links">
                {projects.map(p => (
                  <li key={p}>
                    <Link to={`/catalog/default/group/${p}`}>{p}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="sc-muted">No groups in the catalog.</div>
            )}
          </CardBody>
        </Card>
      )}
    </AdminSubPage>
  );
}
