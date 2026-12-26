import '@fontsource/inter-tight/400.css';
import '@fontsource/inter-tight/500.css';
import '@fontsource/inter-tight/600.css';
import '@fontsource/inter-tight/700.css';
import './style.css';
import { inject } from '@vercel/analytics';
import { startGame } from './game';

inject();
startGame();
