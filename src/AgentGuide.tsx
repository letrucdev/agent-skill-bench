import { useEffect, useState } from 'react'
import { agentPrompt } from '../bench/agent-prompt.mjs'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LANGS, useI18n, type Lang } from '@/i18n'
import { cn } from '@/lib/utils'
import type { Catalog } from '@/types'

function CopyBlock({ text, className }: { text: string; className?: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const copy = async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  return (
    <div className="relative">
      <pre className={cn('overflow-auto rounded-lg border bg-muted/30 p-4 pr-24 font-mono text-xs leading-relaxed whitespace-pre-wrap', className)}>{text}</pre>
      <Button type="button" size="sm" variant="outline" onClick={copy} className="absolute top-2 right-2">{copied ? t('copied') : t('copy')}</Button>
    </div>
  )
}

export function AgentGuide() {
  const { t, lang } = useI18n()
  const [root, setRoot] = useState('<path-to>/skill-bench-template')
  const [promptLang, setPromptLang] = useState<Lang>(lang)
  useEffect(() => { fetch('/api/catalog').then((r) => r.json()).then((c: Catalog & { root: string }) => setRoot(c.root), () => {}) }, [])
  useEffect(() => setPromptLang(lang), [lang])

  const server = `node ${root}/bench/mcp.mjs`
  const json = JSON.stringify({ mcpServers: { 'skill-bench': { command: 'node', args: [`${root}/bench/mcp.mjs`] } } }, null, 2)
  const setups: [string, string, string][] = [
    ['claude', 'Claude Code', `claude mcp add skill-bench -- ${server}`],
    ['codex', 'Codex (~/.codex/config.toml)', `[mcp_servers.skill-bench]\ncommand = "node"\nargs = ["${root}/bench/mcp.mjs"]`],
    ['gemini', 'Gemini CLI (~/.gemini/settings.json)', json],
    ['cursor', 'Cursor (.cursor/mcp.json)', json],
    ['other', 'Other (mcpServers JSON)', json],
  ]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <a href="#/" className="text-sm text-muted-foreground hover:text-foreground">{t('back_runs')}</a>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{t('agent_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('agent_lead')}</p>
      </div>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>{t('prompt_title')}</CardTitle>
          <div role="group" aria-label={t('prompt_lang')} className="flex rounded-lg border p-0.5">
            {(Object.keys(LANGS) as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={promptLang === l} onClick={() => setPromptLang(l)}
                className={cn('rounded-md px-2.5 py-0.5 text-xs', promptLang === l ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground')}>{LANGS[l]}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent><CopyBlock text={agentPrompt(promptLang, root)} className="max-h-[28rem]" /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t('mcp_title')}</CardTitle><CardDescription>{t('mcp_desc')}</CardDescription></CardHeader>
        <CardContent>
          <Tabs defaultValue="claude">
            <TabsList className="flex-wrap">{setups.map(([id, label]) => <TabsTrigger key={id} value={id}>{label.split(' (')[0]}</TabsTrigger>)}</TabsList>
            {setups.map(([id, label, code]) => (
              <TabsContent key={id} value={id} className="mt-3 space-y-2">
                <p className="text-xs text-muted-foreground">{label}</p>
                <CopyBlock text={code} />
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
