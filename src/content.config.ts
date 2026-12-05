import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { blogSchema } from 'starlight-blog/schema';

const schema = docsSchema({ extend: (context) => blogSchema(context).extend({ discussion: z.string().min(1).optional() }) });

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: (context) => schema(context).transform(data => {
      // Starlight deep-clones its full sidebar for every route. The reference
      // middleware only needs declarations from the current include; keep
      // symbols out of the global tree without hiding the pages or search.
      if (data.sidebar.attrs['data-symbol-kind']) data.sidebar.hidden = true;
      return data;
    }),
  }),
};
