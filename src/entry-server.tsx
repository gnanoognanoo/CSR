import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import App, { type AppRouteComponents } from './App';
import CommitteePage from './committee/CommitteePage';
import ProjectOrbitPage from './projects/ProjectOrbitPage';
import MemberOrbitPage from './members/MemberOrbitPage';
import LoginPage from './auth/LoginPage';
import JoinCommunityPage from './join/JoinCommunityPage';
import { getRouteMeta, SSG_ROUTES } from './routes-meta';

const ssgPages: AppRouteComponents = {
  CommitteePage,
  Projects: ProjectOrbitPage,
  Members: MemberOrbitPage,
  LoginPage,
  JoinCommunityPage,
};

export { SSG_ROUTES };

export function render(url: string) {
  const meta = getRouteMeta(url);
  const html = renderToString(
    <React.StrictMode>
      <StaticRouter location={url}>
        <App pages={ssgPages} />
      </StaticRouter>
    </React.StrictMode>,
  );

  return { html, meta };
}
