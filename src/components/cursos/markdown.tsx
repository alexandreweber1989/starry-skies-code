import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

/** Texto das aulas/descrições em markdown (sem HTML cru: o react-markdown ignora por padrão). */
export function Markdown({ texto, className }: { texto: string; className?: string }) {
  return (
    <div
      className={cn(
        "space-y-4 leading-relaxed text-[15px] sm:text-base",
        "[&_h1]:font-serif [&_h1]:text-2xl [&_h2]:font-serif [&_h2]:text-xl [&_h2]:pt-2 [&_h3]:font-semibold [&_h3]:text-lg",
        "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1",
        "[&_blockquote]:border-l-4 [&_blockquote]:border-amber-400 [&_blockquote]:bg-amber-50 [&_blockquote]:px-4 [&_blockquote]:py-2 [&_blockquote]:rounded-r-lg [&_blockquote]:italic",
        "[&_a]:underline [&_a]:underline-offset-4 [&_strong]:font-semibold [&_hr]:my-6",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1",
        className,
      )}
    >
      <ReactMarkdown
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {texto}
      </ReactMarkdown>
    </div>
  );
}
