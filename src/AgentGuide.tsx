import { useEffect, useState } from 'react'
import { agentPrompt } from '../bench/agent-prompt.mjs'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useI18n } from '@/i18n/context'
import { LANG_NAMES, type Lang } from '@/i18n/strings'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Catalog } from '@/types'

const COPIED_MS = 1500

function CopyBlock({ text, className }: { text: string; className?: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const copy = async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), COPIED_MS) }
  return (
    <div className="relative">
      <pre className={cn('overflow-auto rounded-lg border bg-muted/30 p-4 pr-24 font-mono text-xs leading-relaxed whitespace-pre-wrap', className)}>{text}</pre>
      <Button type="button" size="sm" variant="outline" onClick={copy} className="absolute top-2 right-2">{copied ? t('copied') : t('copy')}</Button>
    </div>
  )
}

export function AgentGuide() {
  const { t, lang } = useI18n()
  const [root, setRoot] = useState('<path-to>/agent-skill-bench')
  // Follows the UI language until the user picks another one here.
  const [pickedLang, setPromptLang] = useState<Lang | null>(null)
  const promptLang = pickedLang ?? lang
  useEffect(() => { api<Catalog>('GET', '/api/catalog').then((c) => setRoot(c.root), () => {}) }, [])

  const script = `${root}/bench/mcp.mjs`
  const json = JSON.stringify({ mcpServers: { 'skill-bench': { command: 'node', args: [script] } } }, null, 2)
  // TOML literal string ('…'): Windows backslashes stay as they are.
  const toml = `[mcp_servers.skill-bench]\ncommand = "node"\nargs = ['${script}']`
  const setups: { id: string; name: string; file: string | null; code: string }[] = [
    { id: 'claude', name: 'Claude Code', file: null, code: `claude mcp add skill-bench -- node "${script}"` },
    { id: 'codex', name: 'Codex', file: '~/.codex/config.toml', code: toml },
    { id: 'gemini', name: 'Gemini CLI', file: '~/.gemini/settings.json', code: json },
    { id: 'cursor', name: 'Cursor', file: '.cursor/mcp.json', code: json },
    { id: 'other', name: t('setup_other'), file: t('setup_other_file'), code: json },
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
            {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={promptLang === l} onClick={() => setPromptLang(l)}
                className={cn('rounded-md px-2.5 py-0.5 text-xs', promptLang === l ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground')}>{LANG_NAMES[l]}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent><CopyBlock text={agentPrompt(promptLang, root)} className="max-h-[28rem]" /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t('mcp_title')}</CardTitle><CardDescription>{t('mcp_desc')}</CardDescription></CardHeader>
        <CardContent>
          <Tabs defaultValue="claude">
            <TabsList className="flex-wrap">{setups.map(({ id, name }) => <TabsTrigger key={id} value={id}>{name}</TabsTrigger>)}</TabsList>
            {setups.map(({ id, name, file, code }) => (
              <TabsContent key={id} value={id} className="mt-3 space-y-2">
                <p className="text-xs text-muted-foreground">{file ? `${name} (${file})` : name}</p>
                <CopyBlock text={code} />
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
