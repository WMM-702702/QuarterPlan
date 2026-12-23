import json
import sys

import pytest

from quarterplan.__main__ import main
from quarterplan.catalog import example


def invoke(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["quarterplan", *args])
    main()


def test_compact_output_includes_actual_order_limits_and_collection(monkeypatch, capsys):
    invoke(monkeypatch, "--example", "repayment")
    output = capsys.readouterr().out
    assert "现款上限 27 件，赊销上限 73 件" in output
    assert "季末现金 50 元，下季待收 13,140 元" in output
    assert "有缺口的方案需先补足资金" in output
    assert "实际成交" not in output


def test_committed_orders_survive_lower_sales_in_terminal_output(monkeypatch, capsys, tmp_path):
    path = tmp_path / "orders.json"
    path.write_text(
        json.dumps(
            {"scenario": example("repayment").model_dump(), "shocks": [{"spot": 100, "credit": 50}]}
        ),
        encoding="utf-8",
    )
    invoke(monkeypatch, "--input", str(path))
    output = capsys.readouterr().out
    assert "现款上限 27 件，赊销上限 73 件" in output
    assert "实际成交：现款 27 件，赊销 40 件" in output
    assert "下季待收 7,200 元" in output


def test_exported_input_and_horizon_override(monkeypatch, capsys, tmp_path):
    source = tmp_path / "工厂.json"
    source.write_text(
        json.dumps({"scenario": example("repayment").model_dump()}), encoding="utf-8-sig"
    )
    invoke(monkeypatch, "--input", str(source), "--protect", "--horizon", "1", "--json")
    output = json.loads(capsys.readouterr().out)
    assert output["rolling"]["summary"]["profit"] == 7190
    assert output["protected"]["summary"]["gap"] == 0


def test_cash_check_and_rolling_are_different_questions(monkeypatch, capsys):
    invoke(monkeypatch, "--example", "repayment", "--cash-check", "44", "--json")
    data = json.loads(capsys.readouterr().out)
    assert data["regular"]["threshold"] == 45
    assert data["regular"]["stress"]["gap"] == 100
    invoke(monkeypatch, "--example", "repayment", "--cash-check", "100")
    assert "Q1-Q1" in capsys.readouterr().out


def test_review_uses_the_requested_policy(monkeypatch, capsys):
    invoke(monkeypatch, "--example", "repayment", "--review", "greedy", "--json")
    assert json.loads(capsys.readouterr().out)["total"] == 1000
    invoke(monkeypatch, "--example", "repayment", "--review", "single")
    assert "全期利润差：0 元" in capsys.readouterr().out


@pytest.mark.parametrize(
    "text", [None, "[", "[]", '{"scenario":null}', '{"scenario":{"secret_label":"test"}}']
)
def test_input_errors_are_concise(monkeypatch, capsys, tmp_path, text):
    f = tmp_path / "bad.json"
    if text is not None:
        f.write_text(text, encoding="utf-8")
    with pytest.raises(SystemExit) as exc:
        invoke(monkeypatch, "--input", str(f), "--protect")
    err = capsys.readouterr().err
    assert exc.value.code == 2 and "error:" in err
    assert "Traceback" not in err and "secret_label" not in err
