// Projeto Supabase do app. A chave "anon" é pública por natureza: quem protege os dados
// são as regras de segurança (RLS) do banco. Nunca coloque aqui a chave service_role.
// Dá para trocar sem mexer no código com EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://kernfuritiforopstyuv.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtlcm5mdXJpdGlmb3JvcHN0eXV2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NTc0MzUsImV4cCI6MjExMzAzMzQzNX0.rLQY_R60pB82pFCdJB1mvDPd3BuEB2q0G54cYYRDc4M';
