"""Run with the separate OR-Tools interpreter, not the main HiGHS environment."""

import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from experiments.independent import ROOT, challenge, check_case
from quarterplan.catalog import example


class IndependentChecks(unittest.TestCase):
    def test_threshold_at_hand_calculated_optimum(self):
        factory = example("repayment")
        self.assertEqual(
            challenge(factory, 7190, 5),
            ("better_optimal", 7190, [[{"make": 100, "spot": 27, "credit": 73}]]),
        )
        self.assertEqual(challenge(factory, 7191, 5), ("excluded", None, None))

    def test_verify_a_single_conflict_without_reading_the_proof_table(self):
        with TemporaryDirectory() as workspace:
            source = Path(workspace) / "pair.csv"
            with (ROOT / "formulation.csv").open(encoding="utf-8", newline="") as f:
                pair = [row for row in csv.DictReader(f) if row["id"] == "F38-246"]

            def write(rows):
                with source.open("w", encoding="utf-8", newline="") as stream:
                    writer = csv.DictWriter(stream, fieldnames=list(pair[0]))
                    writer.writeheader()
                    writer.writerows(rows)

            write(pair)
            record = check_case(source, "F38-246")
            self.assertEqual(record["reported"], {"base": 101323, "prefix": 101322})
            self.assertEqual((record["target"], record["status"]), (101324, "excluded"))
            for invalid in (pair[:1], pair + pair[:1]):
                write(invalid)
                with self.assertRaisesRegex(ValueError, "exactly two"):
                    check_case(source, "F38-246")
            write([pair[0], {**pair[1], "input_hash": "other"}])
            with self.assertRaisesRegex(ValueError, "Mismatched factory"):
                check_case(source, "F38-246")

    def test_challenge_checks_on_hand_inventory_at_a_forecast_boundary(self):
        factory = example("factory")
        # Q1 can have only 128 Air in stock at this profit, although 136 slots are allowed.
        state, profit, plan = challenge(factory, 122408, 15, horizon=3, first_stock=(1, 136))
        self.assertEqual((state, profit), ("better_optimal", 122408))
        air = plan[0][1]
        stock = factory.products[1].stock + air["make"] - air["spot"] - air["credit"]
        self.assertEqual(stock, 128)
        self.assertEqual(
            challenge(factory, 122409, 15, horizon=3, first_stock=(1, 136))[0], "excluded"
        )
