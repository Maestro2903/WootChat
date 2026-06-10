-- Create whatsapp_instances table
CREATE TABLE IF NOT EXISTS public.whatsapp_instances (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    instance_name TEXT NOT NULL UNIQUE,
    status TEXT DEFAULT 'disconnected' NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Add updated_at trigger
CREATE OR REPLACE FUNCTION public.set_current_timestamp_updated_at()
RETURNS TRIGGER SET search_path = '' AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_whatsapp_instances_updated_at
  BEFORE UPDATE ON public.whatsapp_instances
  FOR EACH ROW
  EXECUTE FUNCTION public.set_current_timestamp_updated_at();

-- Set up Row Level Security
ALTER TABLE public.whatsapp_instances ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Users can view their own instances"
    ON public.whatsapp_instances
    FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own instances"
    ON public.whatsapp_instances
    FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own instances"
    ON public.whatsapp_instances
    FOR UPDATE
    USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own instances"
    ON public.whatsapp_instances
    FOR DELETE
    USING (auth.uid() = user_id);
