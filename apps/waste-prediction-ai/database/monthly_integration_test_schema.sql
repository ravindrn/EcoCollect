--
-- PostgreSQL database dump
--

\restrict LGsEFQpupzwFb3nZQYY6LD5RnSvktb6DJQiANIjL2AstyxbAVtt3BDJX32NcbfS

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
-- Name: monthly_forecast_predictions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_forecast_predictions (
    id bigint NOT NULL,
    run_id bigint NOT NULL,
    category character varying(30) NOT NULL,
    selected_method character varying(50) NOT NULL,
    actual_method character varying(50) NOT NULL,
    predicted_loads double precision NOT NULL,
    unit character varying(10) DEFAULT 'loads'::character varying NOT NULL,
    CONSTRAINT monthly_forecast_predictions_category_check CHECK (((category)::text = ANY ((ARRAY['deg_loads'::character varying, 'nondeg_loads'::character varying])::text[]))),
    CONSTRAINT monthly_forecast_predictions_finite_loads_check CHECK (((predicted_loads >= (0)::double precision) AND (predicted_loads < 'Infinity'::double precision))),
    CONSTRAINT monthly_forecast_predictions_predicted_loads_check CHECK ((predicted_loads >= (0)::double precision)),
    CONSTRAINT monthly_forecast_predictions_unit_check CHECK (((unit)::text = 'loads'::text))
);


--
-- Name: monthly_forecast_predictions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.monthly_forecast_predictions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.monthly_forecast_predictions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: monthly_forecast_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_forecast_runs (
    id bigint NOT NULL,
    forecast_month date NOT NULL,
    data_through_month date NOT NULL,
    data_source character varying(50) NOT NULL,
    status character varying(20) DEFAULT 'completed'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    input_hash character varying(64),
    CONSTRAINT monthly_forecast_runs_input_hash_check CHECK (((input_hash IS NULL) OR ((input_hash)::text ~ '^[0-9a-f]{64}$'::text))),
    CONSTRAINT monthly_forecast_runs_status_check CHECK (((status)::text = ANY ((ARRAY['completed'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: monthly_forecast_runs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.monthly_forecast_runs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.monthly_forecast_runs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: monthly_waste_loads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_waste_loads (
    month date NOT NULL,
    nondeg_loads double precision NOT NULL,
    deg_loads double precision NOT NULL,
    status text DEFAULT 'confirmed'::text NOT NULL,
    CONSTRAINT monthly_waste_loads_deg_loads_check CHECK ((deg_loads >= (0)::double precision)),
    CONSTRAINT monthly_waste_loads_finite_deg_check CHECK (((deg_loads >= (0)::double precision) AND (deg_loads < 'Infinity'::double precision))),
    CONSTRAINT monthly_waste_loads_finite_nondeg_check CHECK (((nondeg_loads >= (0)::double precision) AND (nondeg_loads < 'Infinity'::double precision))),
    CONSTRAINT monthly_waste_loads_nondeg_loads_check CHECK ((nondeg_loads >= (0)::double precision))
);


--
-- Name: monthly_forecast_predictions monthly_forecast_predictions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_forecast_predictions
    ADD CONSTRAINT monthly_forecast_predictions_pkey PRIMARY KEY (id);


--
-- Name: monthly_forecast_predictions monthly_forecast_predictions_run_id_category_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_forecast_predictions
    ADD CONSTRAINT monthly_forecast_predictions_run_id_category_key UNIQUE (run_id, category);


--
-- Name: monthly_forecast_runs monthly_forecast_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_forecast_runs
    ADD CONSTRAINT monthly_forecast_runs_pkey PRIMARY KEY (id);


--
-- Name: monthly_waste_loads monthly_waste_loads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_waste_loads
    ADD CONSTRAINT monthly_waste_loads_pkey PRIMARY KEY (month);


--
-- Name: monthly_forecast_runs_latest_completed_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX monthly_forecast_runs_latest_completed_idx ON public.monthly_forecast_runs USING btree (forecast_month DESC, created_at DESC, id DESC) WHERE ((status)::text = 'completed'::text);


--
-- Name: monthly_forecast_runs_version_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX monthly_forecast_runs_version_unique_idx ON public.monthly_forecast_runs USING btree (forecast_month, data_through_month, input_hash) WHERE (((status)::text = 'completed'::text) AND (input_hash IS NOT NULL));


--
-- Name: monthly_forecast_predictions monthly_forecast_predictions_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_forecast_predictions
    ADD CONSTRAINT monthly_forecast_predictions_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.monthly_forecast_runs(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict LGsEFQpupzwFb3nZQYY6LD5RnSvktb6DJQiANIjL2AstyxbAVtt3BDJX32NcbfS

