import {t as ui,useLocale} from "@/lib/locale";
import { splitStatement, type StatementMetadata } from "@/lib/statement-header";
import {memo,useMemo,type ReactNode} from "react";

export default memo(function ProblemStatement({ text, metadata, render, hideTitle = false }: {
  text: string;
  metadata?: StatementMetadata;
  hideTitle?: boolean;
  render: (body: string) => ReactNode;
}) {
  useLocale();
  const result = useMemo(()=>splitStatement(text, metadata),[text,metadata]);
  const header = result.metadata;
  const title = hideTitle ? undefined : header?.title;
  return <>
    {header && (title || header.details.length > 0) && <header className="problem-metadata">
      {title && <h3>{title}</h3>}
      <dl>{header.details.map(item => <div key={ui(item.label)}>
        <dt>{ui(item.label)}</dt><dd>{item.value}</dd>
      </div>)}</dl>
    </header>}
    {render(result.text)}
  </>;
});
