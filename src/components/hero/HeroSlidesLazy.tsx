"use client";

import dynamic from "next/dynamic";

/**
 * The hero slideshow, code-split on the client: it is still server-rendered
 * (first slide and LCP unchanged) and its script loads only on pages that
 * render slides, so homepages with a single hero do not download it.
 * (A dynamic import from a Server Component would not split it.)
 */
export const HeroSlidesLazy = dynamic(() => import("./HeroSlides").then((m) => m.HeroSlides));
