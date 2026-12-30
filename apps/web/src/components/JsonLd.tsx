/**
 * Safe inline JSON-LD helper. Escapes `<` to `\u003c` so untrusted text can
 * never break out of the `<script type="application/ld+json">` tag.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
