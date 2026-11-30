import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { getPostUrl, isVisiblePost } from '../utils/posts';

export const GET: APIRoute = async (context) => {
  const posts = (await getCollection('posts', ({ data }) => isVisiblePost(data)))
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());

  return rss({
    title: 'Aymen Naghmouchi - Blog',
    description: 'Writing about software engineering, AI, cloud infrastructure, and open source.',
    site: context.site!,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: getPostUrl(post.id),
    })),
    customData: '<language>en</language>',
  });
};
