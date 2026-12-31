export type Job = {
  id: string; title: string; genre: string; status: string;
  formats: string[]; warnings?: string[]; error?: string;
  startedAt?: number; finishedAt?: number; resolvedDuration?: number; options?: {lyrics?: string; caption?: string; bpm?: number; language?: string};
};
export type Health = {engine: {readiness?: string} | null; ollama: boolean};
export const isActive = (job: Job | null | undefined) => Boolean(job && !['complete','failed'].includes(job.status));
export const stateLabel = (status: string) => ({
  queued:'Solicitação recebida', starting:'Preparando produção', processing:'Gerando sua música',
  running:'Gerando sua música', generating:'Gerando sua música', saving:'Finalizando áudio',
  complete:'Música pronta', failed:'Falha na produção', pending:'Aguardando motor',
  waiting:'Aguardando motor', stopped:'Interrompida', paused:'Pausada',
}[status] ?? (status.includes('warming') ? 'Carregando modelos de IA' : 'Processamento em andamento'));
const errors: [RegExp,string][] = [
  [/One generation at a time/i,'Há uma produção em andamento. Aguarde a conclusão.'],
  [/Enter a song description/i,'Descreva como deseja que sua música soe.'],
  [/Add lyrics/i,'Insira a letra da música.'],
  [/Invalid origin|Local only/i,'Acesso local não autorizado.'],
  [/Song not found/i,'Música não localizada. Atualize a biblioteca.'],
  [/Format unavailable/i,'Formato indisponível.'],
  [/Wrong service/i,'O motor conectado não foi reconhecido.'],
  [/warming/i,'O motor ainda está preparando os modelos.'],
  [/insufficient lyrics/i,'O assistente não retornou uma letra completa. Tente novamente.'],
  [/Previous studio session interrupted/i,'A sessão anterior foi interrompida.'],
  [/Failed to fetch|NetworkError/i,'Não foi possível conectar ao estúdio local.'],
  [/Request too large/i,'O conteúdo excedeu o tamanho permitido.'],
  [/Export HTTP|No audio could be exported/i,'Não foi possível exportar o áudio.']
];
export function message(error: unknown) {
  const raw=error instanceof Error?error.message:String(error);
  return errors.find(([pattern])=>pattern.test(raw))?.[1] ??
    'Não foi possível concluir esta operação. Confira o status do motor local.';
}
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const r=await fetch(url, body===undefined?{cache:'no-store'}:{
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  let result;
  try {result=await r.json();} catch {throw new Error('NetworkError');}
  if(!r.ok) throw new Error(result.error || ('HTTP '+r.status));
  return result as T;
}
export const formatTime = (seconds: number) => {
  const n=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0;
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
};
export const fileUrl=(id:string,format:string)=>'/jobs/'+encodeURIComponent(id)+'/'+encodeURIComponent(format);
