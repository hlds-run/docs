import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repository = 'hlds-run/docs';
const root = fileURLToPath(new URL('../', import.meta.url));

function readHistory() {
  const log = execFileSync('git', [
    'log', '--format=%x1e%H%x00%aN%x00%aE%x00%(trailers:key=Co-authored-by,valueonly,separator=%x1f)',
    '--name-status', '-z', '-M', '--', 'src/content/docs',
  ], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });

  const authors = new Map();
  const pages = new Map();
  const renamed = new Map();
  for (const commit of log.split('\x1e').filter(Boolean)) {
    const [sha, name, email, trailers, ...changes] = commit.split('\0');
    const coAuthors = trailers.trim().split('\x1f').flatMap(value => {
      const match = /^(.*?)\s*<([^>]+)>$/.exec(value.trim());
      return match ? [{ name: match[1], email: match[2] }] : [];
    });
    const keys = [{ name, email }, ...coAuthors].map(author => {
      const key = author.email.toLowerCase();
      if (!authors.has(key)) authors.set(key, { name: author.name, sha });
      if (author.email === email) authors.get(key).authorCommit ??= sha;
      return key;
    });
    for (let index = 0; index < changes.length; index += 2) {
      const status = changes[index].trim();
      if (!status || status === 'D') continue;
      const path = changes[index + 1];
      const renamedTo = status.startsWith('R') ? changes[++index] : undefined;
      const currentPath = renamed.get(renamedTo ?? path) ?? renamedTo ?? path;
      if (renamedTo) renamed.set(path, currentPath);
      if (!pages.has(currentPath)) pages.set(currentPath, new Set());
      for (const key of keys) pages.get(currentPath).add(key);
    }
  }
  return { authors, pages };
}

async function githubData(path) {
  try {
    const headers = { Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    const response = await fetch('https://api.github.com' + path, { headers, signal: AbortSignal.timeout(3000) });
    if (response.ok) return await response.json();
  } catch {
    // Authors without a GitHub account or network lookup still get their Git author name.
  }
}

async function githubLogin(email, sha) {
  const noreply = /^(?:\d+\+)?([a-z0-9-]+)@users\.noreply\.github\.com$/i.exec(email);
  if (noreply) return noreply[1];
  if (sha) return (await githubData(`/repos/${repository}/commits/${sha}`))?.author?.login;
}

async function contributorData() {
  const { authors, pages } = readHistory();
  const users = new Map();
  const profiles = new Map(await Promise.all([...authors].map(async ([email, { name, sha, authorCommit }]) => {
    const login = await githubLogin(email, authorCommit);
    if (!login) return [email, { name, href: `https://github.com/${repository}/commit/${sha}` }];
    if (!users.has(login)) users.set(login, githubData(`/users/${login}`));
    const displayName = (await users.get(login))?.name?.trim() || name;
    return [email, { name: displayName, login, href: `https://github.com/${login}`, avatar: `https://github.com/${login}.png?size=64` }];
  })));
  return Object.fromEntries([...pages].map(([path, authors]) => [
    path,
    [...new Map([...authors].map(email => {
      const profile = profiles.get(email);
      return [profile.avatar ?? email, profile];
    })).values()],
  ]));
}

export default function pageContributors() {
  const moduleId = 'virtual:docs-contributors';
  return {
    name: 'page-contributors',
    hooks: {
      'astro:config:setup': ({ updateConfig, logger }) => {
        let data;
        updateConfig({
          vite: {
            plugins: [{
              name: 'page-contributors',
              resolveId: id => id === moduleId ? '\0' + moduleId : undefined,
              async load(id) {
                if (id !== '\0' + moduleId) return;
                data ??= contributorData().catch(error => {
                  logger.warn('Unable to read page authors from Git: ' + error.message);
                  return {};
                });
                return 'export default ' + JSON.stringify(await data);
              },
            }],
          },
        });
      },
    },
  };
}
