import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const CORES = [
  ['Marinho', '#022259', 'bg-primary'],
  ['Assinatura', '#478603', 'bg-[#478603]'],
  ['Ação', '#387000', 'bg-[#387000]'],
  ['Fundo', '#f5f7fa', 'bg-background border'],
  ['Tinta', '#102443', 'bg-foreground'],
  ['Foco', '#245cbe', 'bg-[#245cbe]'],
];

export function EstiloPage() {
  return (
    <section className="mx-auto grid max-w-5xl gap-6">
      <header className="grid gap-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-[#4c7a2f]">Sistema · padrão executivo</p>
        <h1 className="text-2xl font-bold tracking-tight text-primary">Estilo</h1>
        <p className="text-sm text-muted-foreground">
          Os tokens e componentes que todas as telas usam. Qualquer tela nova parte daqui.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cores</CardTitle>
          <CardDescription>Paleta Tua: marinho de marca, verde de assinatura, ação e neutros.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {CORES.map(([nome, hex, cls]) => (
            <div key={nome} className="grid gap-1">
              <span className={`h-10 w-24 rounded-md ${cls}`} />
              <span className="text-xs font-semibold">{nome}</span>
              <span className="text-[11px] text-muted-foreground">{hex}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Botões</CardTitle>
          <CardDescription>Uma hierarquia só: uma ação primária por tela.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button>Primário</Button>
          <Button variant="secondary">Secundário</Button>
          <Button variant="outline">Contorno</Button>
          <Button variant="ghost">Fantasma</Button>
          <Button variant="destructive">Destrutivo</Button>
          <Button size="sm">Pequeno</Button>
          <Button disabled>Desabilitado</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Formulário e status</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid max-w-sm gap-2">
            <Label htmlFor="estilo-busca">Buscar cliente</Label>
            <Input id="estilo-busca" placeholder="Nome, portal ou CNPJ" />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox /> Marcar todos
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch /> Ativo
            </label>
            <Badge>Login confirmado</Badge>
            <Badge variant="secondary">Não testado</Badge>
            <Badge variant="destructive">Credencial desatualizada</Badge>
            <Badge variant="outline">Sem credencial</Badge>
          </div>
          <Alert>
            <AlertTitle>Título do aviso</AlertTitle>
            <AlertDescription>Mensagem padrão para avisos e estados.</AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tabela densa</CardTitle>
          <CardDescription>Cabeçalho fixo, linha de 40 px, números tabulares.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Portal</TableHead>
                <TableHead>Login</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">2VO CONSULTORIA EMPRESARIAL</TableCell>
                <TableCell>SulAmérica Saúde — Empresa</TableCell>
                <TableCell><Badge>Login confirmado</Badge></TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">EDUCARE — ADMINISTRAÇÃO DE BENS</TableCell>
                <TableCell>SulAmérica Saúde — Empresa</TableCell>
                <TableCell><Badge>Login confirmado</Badge></TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <div className="mt-3 grid gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
