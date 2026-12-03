declare module 'virtual:docs-contributors' {
  const contributorsByPath: Record<string, { name: string; href: string; avatar?: string }[]>;
  export default contributorsByPath;
}
