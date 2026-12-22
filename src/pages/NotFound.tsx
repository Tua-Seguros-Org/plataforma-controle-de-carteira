import { Link } from "react-router-dom";

const NotFound = () => {
  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-5 text-foreground">
      <div className="text-center">
        <h1 className="text-3xl font-bold mb-4">Página não encontrada</h1>
        <Link to="/" className="text-primary underline underline-offset-4">Voltar à Plataforma Tua</Link>
      </div>
    </main>
  );
};

export default NotFound;
