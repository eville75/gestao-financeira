import '@fontsource-variable/figtree';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { cuidarDaAtualizacao } from './estado/atualizacao';
import './estado/instalacao';
import { ProvedorSessao } from './estado/sessao';
import './estado/tema';
import './estilos.css';

createRoot(document.getElementById('app')!).render(<StrictMode><ProvedorSessao><App /></ProvedorSessao></StrictMode>);
cuidarDaAtualizacao();
