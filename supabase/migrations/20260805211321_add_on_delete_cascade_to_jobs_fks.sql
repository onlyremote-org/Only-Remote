DO $$ 
BEGIN
    -- Update saved_jobs foreign key to ON DELETE CASCADE
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'saved_jobs') THEN
        ALTER TABLE public.saved_jobs DROP CONSTRAINT IF EXISTS saved_jobs_job_id_fkey;
        ALTER TABLE public.saved_jobs ADD CONSTRAINT saved_jobs_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.jobs(id) ON DELETE CASCADE;
    END IF;

    -- Update auto_applications foreign key to ON DELETE CASCADE
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'auto_applications') THEN
        ALTER TABLE public.auto_applications DROP CONSTRAINT IF EXISTS auto_applications_job_id_fkey;
        ALTER TABLE public.auto_applications ADD CONSTRAINT auto_applications_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.jobs(id) ON DELETE CASCADE;
    END IF;
    
    -- Update auto_apply_history foreign key to ON DELETE CASCADE (fallback for older schema)
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'auto_apply_history') THEN
        ALTER TABLE public.auto_apply_history DROP CONSTRAINT IF EXISTS auto_apply_history_job_id_fkey;
        ALTER TABLE public.auto_apply_history ADD CONSTRAINT auto_apply_history_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.jobs(id) ON DELETE CASCADE;
    END IF;
END $$;
