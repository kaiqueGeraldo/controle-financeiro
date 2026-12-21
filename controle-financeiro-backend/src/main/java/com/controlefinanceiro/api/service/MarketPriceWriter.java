package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.event.UserFinancialDataChangedEvent;
import com.controlefinanceiro.api.domain.investment.InvestmentRepository;
import com.controlefinanceiro.api.domain.investment.ValuationBasis;
import org.springframework.context.ApplicationEventPublisher;
import java.time.Clock;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Quote network requests finish before this local, guarded write transaction. */
@Service
public class MarketPriceWriter {
    private final InvestmentRepository investments;
    private final FinancialInventoryGuard guard;

    private final Clock clock;
    private final ApplicationEventPublisher events;

    public MarketPriceWriter(InvestmentRepository investments, FinancialInventoryGuard guard,
                             Clock clock, ApplicationEventPublisher events) {
        this.clock = clock;
        this.events = events;
        this.investments = investments;
        this.guard = guard;
    }

    @Transactional
    public void update(UUID owner, UUID id, BigDecimal price, LocalDate date) {
        guard.writer(owner);
        investments.findOwnedForAllocation(id, owner).ifPresent(asset -> {
            LocalDate previous = asset.getValuationDate();
            if (!"UNIT".equals(asset.getPositionMode()) || (previous != null && date.isBefore(previous))) return;
            // A sale or manual valuation may have committed since the network request.
            if (asset.getQuantity() == null || asset.getQuantity().signum() <= 0) return;
            if (date.equals(previous)) {
                if (asset.getValuationBasis() != ValuationBasis.PRICE || !"BRAPI".equals(asset.getValuationSource())) return;
                if (asset.getCurrentPrice() != null && price.compareTo(asset.getCurrentPrice()) == 0) return;
            }
            asset.evaluate(price, date, "BRAPI");
            events.publishEvent(new UserFinancialDataChangedEvent(owner, LocalDate.now(clock).getYear()));
        });
    }
}
