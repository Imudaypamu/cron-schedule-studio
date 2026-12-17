resource "aws_cloudwatch_event_rule" "glue_orders_nightly" {
  name                = "glue-orders-nightly"
  schedule_expression = "cron(0 2 * * ? *)"
}

resource "aws_cloudwatch_event_rule" "crawler_refresh" {
  name                = "crawler-refresh"
  schedule_expression = "rate(6 hours)"
}

resource "aws_cloudwatch_event_rule" "inventory_snapshot" {
  name                = "inventory-snapshot"
  schedule_expression = "cron(15 0/4 ? * MON-FRI *)"
}

resource "aws_scheduler_schedule" "quarter_close" {
  name                = "quarter-close"
  schedule_expression = "cron(0 9 L 3,6,9,12 ? *)"
}
