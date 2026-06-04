-- Create system_settings table to store dynamic configurations like active AI models
CREATE TABLE IF NOT EXISTS public.system_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- Allow public read access to system_settings (for fetching models on the frontend/client if needed)
CREATE POLICY "Allow public read access to system_settings" 
    ON public.system_settings 
    FOR SELECT 
    USING (true);

-- Allow service_role write access to system_settings (for the cron job to update it)
CREATE POLICY "Allow service_role write access to system_settings"
    ON public.system_settings
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Insert initial hardcoded working models as seed data
INSERT INTO public.system_settings (key, value)
VALUES (
    'openrouter_models',
    '["meta-llama/llama-3.3-70b-instruct:free", "google/gemma-4-31b-it:free", "nousresearch/hermes-3-llama-3.1-405b:free", "google/gemma-4-26b-a4b-it:free", "meta-llama/llama-3.2-3b-instruct:free"]'::jsonb
)
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value;
