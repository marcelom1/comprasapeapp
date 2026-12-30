// Projeto Firebase (console.firebase.google.com → compras-dados).
// Estes valores não são secretos: quem protege os dados são as regras do Firestore.
export const FIREBASE = {
  apiKey: 'AIzaSyBELC22MJMZTQv49qjxFzrHqQKSqgMpC3E',
  authDomain: 'compras-dados.firebaseapp.com',
  projectId: 'compras-dados',
  storageBucket: 'compras-dados.firebasestorage.app',
  messagingSenderId: '1076776061689',
  appId: '1:1076776061689:web:5decb3b2317d66691b3028',
};
export const GOOGLE_WEB_CLIENT_ID = '1076776061689-30uicm29slhvpuhri938vpspbb12jcj0.apps.googleusercontent.com';   // login nativo no app Android
export const REPO = 'marcelom1/comprasapeapp';

// Ponto de partida; tudo pode ser mudado em Ajustes
export const COMODOS = [
  { id: 'sala', nome: 'Sala' }, { id: 'cozinha', nome: 'Cozinha' }, { id: 'quarto', nome: 'Quarto' },
  { id: 'banheiro', nome: 'Banheiro' }, { id: 'lavanderia', nome: 'Lavanderia' }, { id: 'varanda', nome: 'Varanda' },
];
export const TIPOS = [
  { id: 'moveis', nome: 'Móveis' }, { id: 'eletro', nome: 'Eletrodomésticos' }, { id: 'eletronicos', nome: 'Eletrônicos' },
  { id: 'loucas', nome: 'Louças e utensílios' }, { id: 'metais', nome: 'Louças e metais de banho' }, { id: 'iluminacao', nome: 'Iluminação' },
  { id: 'cama', nome: 'Cama, mesa e banho' }, { id: 'decoracao', nome: 'Decoração' }, { id: 'outros', nome: 'Outros' },
];
