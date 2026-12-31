import { createClient } from "next-sanity";

import { apiVersion, dataset, projectId } from "../env";

export const uncachedClient = createClient({
  apiVersion,
  dataset,
  projectId,
  useCdn: false,
});

// Public content reads can use Sanity’s cache independently of the live API quota.
export const client = uncachedClient.withConfig({
  perspective: "published",
  useCdn: true,
});
