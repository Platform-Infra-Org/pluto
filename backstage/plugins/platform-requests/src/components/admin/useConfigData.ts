import { useEffect, useState } from 'react';
import { useApi } from '@backstage/core-plugin-api';
import {
  NamingView,
  NodeView,
  platformConfigApiRef,
} from '../../platformConfigApi';

export type ConfigData = {
  nodes: NodeView[];
  naming: NamingView[];
  projects: string[];
};

/** Everything the admin screens show, from /api/config, in one load. */
export function useConfigData(): { data?: ConfigData; error?: string } {
  const api = useApi(platformConfigApiRef);
  const [state, setState] = useState<{ data?: ConfigData; error?: string }>({});
  useEffect(() => {
    let live = true;
    Promise.all([api.getNodes(), api.getProjects()])
      .then(([{ nodes, naming }, projects]) => {
        if (live) setState({ data: { nodes, naming, projects } });
      })
      .catch(e => {
        if (live) setState({ error: String(e) });
      });
    return () => {
      live = false;
    };
  }, [api]);
  return state;
}
