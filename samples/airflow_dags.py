from datetime import datetime
from airflow import DAG
from airflow.operators.empty import EmptyOperator

with DAG(dag_id="sales_daily_load", schedule="30 2 * * *", start_date=datetime(2024, 1, 1), catchup=False) as dag:
    EmptyOperator(task_id="start")

with DAG(dag_id="clickstream_hourly", schedule_interval="5 * * * *", start_date=datetime(2024, 1, 1)) as dag2:
    EmptyOperator(task_id="start")

with DAG(dag_id="finance_month_end", schedule="0 6 28-31 * *", start_date=datetime(2024, 1, 1)) as dag3:
    EmptyOperator(task_id="start")

with DAG(dag_id="weekly_reporting", schedule="0 7 * * MON", start_date=datetime(2024, 1, 1)) as dag4:
    EmptyOperator(task_id="start")
