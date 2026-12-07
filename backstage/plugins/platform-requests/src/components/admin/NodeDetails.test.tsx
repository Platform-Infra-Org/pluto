import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { SEED_NODES } from '../../adminFixtures';
import { NodeDetails } from './NodeDetails';

const naming = [
  {
    level: 'environment',
    name: 'production',
    tokens: { host: 'prd', cname: 'prod' },
  },
];

describe('NodeDetails', () => {
  it('shows the resolved config with where each value is set', () => {
    render(
      <NodeDetails nodes={SEED_NODES} naming={naming} node={SEED_NODES[6]} />,
    );
    const row = screen.getByRole('row', { name: /cluster_size/ });
    expect(row).toHaveTextContent('20');
    expect(row).toHaveTextContent('environment');
    expect(row).toHaveTextContent(/overrides/i);
    expect(screen.getByRole('row', { name: /aws_vpc_id/ })).toHaveTextContent(
      'region',
    );
    expect(screen.getByText(/prd/)).toBeInTheDocument();
  });

  it('says when a node sets nothing itself', () => {
    render(<NodeDetails nodes={SEED_NODES} naming={[]} node={SEED_NODES[5]} />);
    expect(
      screen.getByText(/everything here is inherited/),
    ).toBeInTheDocument();
    expect(screen.getByText(/None for this environment/)).toBeInTheDocument();
  });
});
