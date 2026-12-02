--
-- PostgreSQL database dump
--

\restrict XLdxTunyLjQjtPIfHc8NJ3UZp2ls5b26AIF4FsZCYzKiLwUrc2WSTPeVtiQeQng

-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: collection_calendar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collection_calendar (
    date date NOT NULL,
    working_day integer NOT NULL,
    CONSTRAINT collection_calendar_working_day_check CHECK ((working_day = ANY (ARRAY[0, 1])))
);


--
-- Name: daily_collection_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_collection_history (
    date date NOT NULL,
    collected_kg double precision NOT NULL,
    source_type character varying(20) NOT NULL,
    CONSTRAINT daily_collection_history_collected_kg_check CHECK ((collected_kg >= (0)::double precision)),
    CONSTRAINT daily_collection_history_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['actual'::character varying, 'synthetic'::character varying])::text[])))
);


--
-- Name: forecast_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.forecast_runs (
    id bigint NOT NULL,
    forecast_as_of date NOT NULL,
    model_version character varying(50) NOT NULL,
    data_source character varying(50) NOT NULL,
    status character varying(20) DEFAULT 'completed'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    input_hash character varying(64),
    model_hash character varying(64),
    algorithm_version character varying(50),
    history_through_date date,
    actual_record_count integer,
    synthetic_record_count integer,
    missed_working_days integer,
    history_is_fresh boolean,
    CONSTRAINT forecast_runs_actual_count_check CHECK (((actual_record_count IS NULL) OR (actual_record_count >= 0))),
    CONSTRAINT forecast_runs_history_date_check CHECK (((history_through_date IS NULL) OR (history_through_date <= forecast_as_of))),
    CONSTRAINT forecast_runs_input_hash_check CHECK (((input_hash IS NULL) OR ((input_hash)::text ~ '^[0-9a-f]{64}$'::text))),
    CONSTRAINT forecast_runs_missed_days_check CHECK (((missed_working_days IS NULL) OR (missed_working_days >= 0))),
    CONSTRAINT forecast_runs_model_hash_check CHECK (((model_hash IS NULL) OR ((model_hash)::text ~ '^[0-9a-f]{64}$'::text))),
    CONSTRAINT forecast_runs_status_check CHECK (((status)::text = ANY ((ARRAY['completed'::character varying, 'failed'::character varying])::text[]))),
    CONSTRAINT forecast_runs_synthetic_count_check CHECK (((synthetic_record_count IS NULL) OR (synthetic_record_count >= 0))),
    CONSTRAINT forecast_runs_version_metadata_check CHECK ((((input_hash IS NULL) AND (model_hash IS NULL) AND (algorithm_version IS NULL) AND (history_through_date IS NULL) AND (actual_record_count IS NULL) AND (synthetic_record_count IS NULL) AND (missed_working_days IS NULL) AND (history_is_fresh IS NULL)) OR ((input_hash IS NOT NULL) AND (model_hash IS NOT NULL) AND (algorithm_version IS NOT NULL) AND (length(TRIM(BOTH FROM algorithm_version)) > 0) AND (history_through_date IS NOT NULL) AND (actual_record_count IS NOT NULL) AND (synthetic_record_count IS NOT NULL) AND (missed_working_days IS NOT NULL) AND (history_is_fresh IS NOT NULL) AND (((actual_record_count)::bigint + (synthetic_record_count)::bigint) > 0))))
);


--
-- Name: forecast_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.forecast_runs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.forecast_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: waste_predictions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.waste_predictions (
    id bigint NOT NULL,
    run_id bigint NOT NULL,
    target_date date NOT NULL,
    predicted_kg double precision NOT NULL,
    working_day integer NOT NULL,
    unit character varying(10) DEFAULT 'kg'::character varying NOT NULL,
    CONSTRAINT waste_predictions_finite_kg_check CHECK ((predicted_kg < 'Infinity'::double precision)),
    CONSTRAINT waste_predictions_predicted_kg_check CHECK ((predicted_kg >= (0)::double precision)),
    CONSTRAINT waste_predictions_unit_check CHECK (((unit)::text = 'kg'::text)),
    CONSTRAINT waste_predictions_working_day_check CHECK ((working_day = ANY (ARRAY[0, 1])))
);


--
-- Name: waste_predictions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.waste_predictions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.waste_predictions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: collection_calendar collection_calendar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_calendar
    ADD CONSTRAINT collection_calendar_pkey PRIMARY KEY (date);


--
-- Name: daily_collection_history daily_collection_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_collection_history
    ADD CONSTRAINT daily_collection_history_pkey PRIMARY KEY (date);


--
-- Name: forecast_runs forecast_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.forecast_runs
    ADD CONSTRAINT forecast_runs_pkey PRIMARY KEY (id);


--
-- Name: waste_predictions waste_predictions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waste_predictions
    ADD CONSTRAINT waste_predictions_pkey PRIMARY KEY (id);


--
-- Name: waste_predictions waste_predictions_run_id_target_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waste_predictions
    ADD CONSTRAINT waste_predictions_run_id_target_date_key UNIQUE (run_id, target_date);


--
-- Name: forecast_runs_latest_completed_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX forecast_runs_latest_completed_idx ON public.forecast_runs USING btree (forecast_as_of DESC, created_at DESC, id DESC) WHERE ((status)::text = 'completed'::text);


--
-- Name: forecast_runs_version_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX forecast_runs_version_unique_idx ON public.forecast_runs USING btree (forecast_as_of, model_version, input_hash) WHERE ((input_hash IS NOT NULL) AND ((status)::text = 'completed'::text));


--
-- Name: waste_predictions waste_predictions_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.waste_predictions
    ADD CONSTRAINT waste_predictions_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.forecast_runs(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict XLdxTunyLjQjtPIfHc8NJ3UZp2ls5b26AIF4FsZCYzKiLwUrc2WSTPeVtiQeQng

