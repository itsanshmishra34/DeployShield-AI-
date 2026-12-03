# When a green health check hides a broken checkout

## A checkout that quietly loses the order

Imagine a fictional shop deploying a payment adapter. Its health handler still returns 200 because the Node process can answer requests. Customers can browse products and submit a cart. Some receive an error at settlement. Others appear to succeed, yet the total stored with their order differs from the cart. In the latter case even checking the outer HTTP response for success can miss the regression.

The missing observation is a business invariant. For ShieldMart, a successful purchase produces an order whose line items and total satisfy the checkout contract. Monitoring the process and exercising that invariant answer different operational questions.

## The operator’s decision

A failed checkout coinciding with deployment is evidence worth investigating. It might also indicate a shared dependency outage. Sending everything to stable before testing the older version can hide this distinction. Conversely, waiting for support tickets leaves more customers exposed. A stable control and a bounded recovery sequence give a small team two concrete measurements on which to act.

## Consequences and evidence

Possible outcomes include abandoned carts, repeat attempts, duplicate orders, customer support work and uncertainty about when service recovered. Their financial effect depends on traffic, conversion, order value and the duration of exposure. This project supplies no merchant revenue or loss data. [Business impact](BUSINESS_IMPACT.md) defines what a pilot would measure.

AWS describes the same monitoring technique at the platform level. CloudWatch Synthetics canaries can follow a customer’s route on a schedule even when user traffic is absent. [CloudWatch Synthetics documentation](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries.html)
