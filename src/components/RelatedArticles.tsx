import Link from "next/link";
import { Container } from "@/components/Container";
import { Icon } from "@/components/ui/Icon";
import { postCopy } from "@/content/copy/blog";
import { postDates, postIds, type PostId } from "@/content/slugs";
import { postHref, type Locale } from "@/i18n/config";

const TITLE: Record<Locale, string> = {
  nl: "Tips en uitleg in de blog",
  en: "Tips and guides on the blog",
  tr: "Blogda ipuçları ve açıklamalar",
};

/**
 * Blog articles about any of these treatments, newest first. Automatic: a new
 * article that lists a treatment in its `treatments` is linked from that
 * treatment's page (and from related articles) without further edits.
 */
export function relatedPosts(locale: Locale, treatments: readonly string[], excludeTitle?: string, limit = 3): PostId[] {
  const wanted = new Set(treatments);
  return [...postIds]
    .filter((id) => {
      const c = postCopy(locale, id);
      return c.seoTitle !== excludeTitle && (c.treatments as readonly string[]).some((t) => wanted.has(t));
    })
    .sort((a, b) => postDates[b].localeCompare(postDates[a]))
    .slice(0, limit);
}

/** Card links to related blog articles; renders nothing when there are none. */
export function RelatedArticleLinks({ locale, posts }: { locale: Locale; posts: PostId[] }) {
  if (!posts.length) return null;
  return (
    <div>
      <h2 className="eyebrow">{TITLE[locale]}</h2>
      <ul className="mt-6 grid gap-4 sm:grid-cols-3">
        {posts.map((id) => (
          <li key={id}>
            <Link
              href={postHref(locale, id)}
              className="star-glint group flex h-full items-center justify-between gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-5 font-serif text-[1.3rem] leading-tight text-ink transition-colors hover:border-ink/40"
            >
              {postCopy(locale, id).seoTitle}
              <Icon name="arrow" className="h-4 w-4 shrink-0 text-accent-deep transition-transform duration-500 group-hover:translate-x-1" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Full-width section with related blog articles for treatment, category and section pages. */
export function RelatedArticles({ locale, treatments }: { locale: Locale; treatments: readonly string[] }) {
  const posts = relatedPosts(locale, treatments);
  if (!posts.length) return null;
  return (
    <section className="section-tight border-t border-line">
      <Container>
        <RelatedArticleLinks locale={locale} posts={posts} />
      </Container>
    </section>
  );
}
