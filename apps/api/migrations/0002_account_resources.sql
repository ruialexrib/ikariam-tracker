ALTER TABLE scores ADD COLUMN gold INTEGER CHECK(gold >= 0);
ALTER TABLE scores ADD COLUMN trade_ships INTEGER CHECK(trade_ships >= 0);
ALTER TABLE scores ADD COLUMN freighters INTEGER CHECK(freighters >= 0);
ALTER TABLE scores ADD COLUMN ambrosia INTEGER CHECK(ambrosia >= 0);
