export function getPostUrl(id: string): string {
  return `${import.meta.env.BASE_URL}posts/${id.replace(/\.md$/, '')}/`;
}

export function isVisiblePost(data: { draft: boolean }): boolean {
  return !data.draft || import.meta.env.DEV;
}
